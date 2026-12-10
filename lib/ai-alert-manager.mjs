import crypto from 'node:crypto';

const PROVIDER_NAMES = {
  antigravity: 'Antigravity',
  claude: 'Claude',
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
};

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function stableHash(str) {
  return crypto.createHash('sha1').update(String(str || '')).digest('hex').slice(0, 10);
}

function addBoundedSet(set, value, maxSize = 250) {
  if (!value) return;
  if (set.has(value)) set.delete(value);
  set.add(value);
  while (set.size > maxSize) {
    const oldest = set.values().next().value;
    set.delete(oldest);
  }
}

function applyQuestionStep(alert, idx) {
  const qs = Array.isArray(alert.questions) ? alert.questions : [];
  const safeIdx = Math.max(0, Math.min(idx, Math.max(0, qs.length - 1)));
  const q = qs[safeIdx] || { question: '', options: [], isMultiSelect: false };
  const total = qs.length || 1;
  const pName = alert.providerName || PROVIDER_NAMES[alert.provider] || 'Antigravity';
  const isTest = alert.source === 'test';

  alert.questionIndex = safeIdx;
  alert.questionTotal = total;
  alert.body = q.question || '';
  alert.question = q.question || '';
  alert.multiSelect = !!q.isMultiSelect;
  alert.extraQuestionsCount = Math.max(0, total - safeIdx - 1);
  alert.createdAt = Date.now();

  if (total > 1) {
    alert.title = `${pName} question ${safeIdx + 1} of ${total}${isTest ? ' (Test)' : ''}`;
    alert.titleAr = `سؤال من ${pName === 'Antigravity' ? 'أنتي جرافيتي' : pName} (${safeIdx + 1} من ${total})${isTest ? ' (تجربة)' : ''}`;
  } else {
    alert.title = `${pName} has a question for you${isTest ? ' (Test)' : ''}`;
    alert.titleAr = `${pName === 'Antigravity' ? 'أنتي جرافيتي' : pName} بيسألك سؤال — اختار ردك${isTest ? ' (تجربة)' : ''}`;
  }

  alert.actions = (Array.isArray(q.options) ? q.options : []).slice(0, 6).map((opt, optIdx) => ({
    id: `opt_${safeIdx}_${optIdx}`,
    label: String(opt || '').trim(),
    role: 'option',
    kind: 'option',
    optionIndex: optIdx,
  })).filter((a) => a.label);

  return alert;
}

/**
 * Tracks live AI activity across Antigravity, Claude, ChatGPT, and Gemini,
 * firing deduplicated alerts for:
 *  1) Task completed (WORKING -> WAITING_USER / generating -> done / CLI stop)
 *  2) Permission prompts (UIA Approve/Reject pairs & official Claude Code hooks)
 *  3) Multi-question ask_question wizards (walks through EVERY question 1..N sequentially without losing Q2 or re-firing Q1!)
 */
export class AiAlertManager {
  constructor({
    winBridge,
    getSettings,
    onNewAlert,
    onAlertDismissed,
    onStateChanged,
    doneSettleMs = 11000,
    doneSettleAllStepsDoneMs = 6000,
    uiaStopTicksRequired = 7,
    cliDoneAgeSec = 28,
  } = {}) {
    this.winBridge = winBridge || null;
    this.getSettings = typeof getSettings === 'function'
      ? getSettings
      : () => ({ aiNotifyEnabled: true, aiNotifyDone: true, aiNotifyPrompts: true });
    this.onNewAlert = typeof onNewAlert === 'function' ? onNewAlert : () => {};
    this.onAlertDismissed = typeof onAlertDismissed === 'function' ? onAlertDismissed : () => {};
    this.onStateChanged = typeof onStateChanged === 'function' ? onStateChanged : () => {};
    this.doneSettleMs = Math.max(0, Number(doneSettleMs) || 0);
    this.doneSettleAllStepsDoneMs = Math.max(0, Number(doneSettleAllStepsDoneMs) || 0);
    this.uiaStopTicksRequired = Math.max(1, Number(uiaStopTicksRequired) || 5);
    this.cliDoneAgeSec = Math.max(5, Number(cliDoneAgeSec) || 28);

    this.seeded = false;
    this.activeAlerts = new Map(); // id -> alert
    this.history = [];             // recent resolved / done alerts (newest first, max 14)

    // Permanent suppression for answered/dismissed transcript question stepKeys (NEVER expires after 45s!)
    this._doneQuestionKeys = new Set();
    // Suppression for currently-visible dismissed/answered UIA permission prompts (clears only when prompt leaves screen!)
    this._dismissedUiaKeys = new Map(); // pKey -> { provider, absentTicks }

    // Per-session & per-provider state baselines
    this._agState = new Map();          // convId -> { liveState, lastCompletedStep, sawWorking }
    this._cliState = new Map();         // provider:sessionId -> { liveState, sawWorking, notifiedDone }
    this._uiaGenState = new Map();      // provider -> { generating, stopTicks }
    this._uiaPromptIds = new Map();     // provider -> active alertId
    this._questionAlertIds = new Map(); // convId -> active alertId
    this._hookWaiters = new Map();      // alertId -> { resolve, timer }
  }

  _cfg() {
    const s = this.getSettings() || {};
    return {
      enabled: s.aiNotifyEnabled !== false,
      done: s.aiNotifyDone !== false,
      prompts: s.aiNotifyPrompts !== false,
    };
  }

  getState() {
    const active = Array.from(this.activeAlerts.values())
      .filter((a) => !a.resolved)
      .sort((a, b) => b.createdAt - a.createdAt);
    return {
      active,
      history: this.history.slice(0, 14),
      pendingCount: active.filter((a) => a.kind === 'permission' || a.kind === 'question').length,
    };
  }

  _recordHistory(alert) {
    const idx = this.history.findIndex((h) => h.id === alert.id);
    const entry = {
      id: alert.id,
      provider: alert.provider,
      providerName: alert.providerName,
      kind: alert.kind,
      title: alert.title,
      titleAr: alert.titleAr,
      body: alert.body,
      resolved: !!alert.resolved,
      resolvedLabel: alert.resolvedLabel || '',
      createdAt: alert.createdAt,
      resolvedAt: alert.resolvedAt || Date.now(),
    };
    if (idx >= 0) this.history[idx] = entry;
    else this.history.unshift(entry);
    if (this.history.length > 14) this.history.length = 14;
  }

  _emitNewAlert(alert, pushToPhone = true) {
    if (alert.kind === 'done') {
      this._recordHistory(alert);
    } else {
      if (this.activeAlerts.size >= 30 && !this.activeAlerts.has(alert.id)) {
        const oldestId = this.activeAlerts.keys().next().value;
        if (oldestId) this.activeAlerts.delete(oldestId);
      }
      this.activeAlerts.set(alert.id, alert);
    }
    if (pushToPhone) {
      this.onNewAlert(alert);
    }
    this.onStateChanged(this.getState());
  }

  _markDedupSuppressed(alert) {
    if (!alert || !alert._dedupKey) return;
    if (alert.kind === 'question' || alert.source === 'transcript') {
      addBoundedSet(this._doneQuestionKeys, alert._dedupKey);
    } else if (alert.source === 'uia') {
      this._dismissedUiaKeys.set(alert._dedupKey, { provider: alert.provider, absentTicks: 0 });
    }
  }

  _resolveAlertInternal(alertId, resolvedLabel = '', suppressDedup = false) {
    const alert = this.activeAlerts.get(alertId);
    if (!alert) return false;
    alert.resolved = true;
    alert.resolvedLabel = resolvedLabel;
    alert.resolvedAt = Date.now();
    this.activeAlerts.delete(alertId);
    if (suppressDedup) {
      this._markDedupSuppressed(alert);
    }
    if (alert.convId && this._questionAlertIds.get(alert.convId) === alertId) {
      this._questionAlertIds.delete(alert.convId);
    }
    if (this._uiaPromptIds.get(alert.provider) === alertId) {
      this._uiaPromptIds.delete(alert.provider);
    }
    this._recordHistory(alert);
    this.onAlertDismissed(alertId, resolvedLabel);
    this.onStateChanged(this.getState());
    return true;
  }

  /**
   * Process a fresh AI snapshot + optional WinBridge UIA prompt scan.
   * Called every ~2-2.5s whenever AI notifications are enabled.
   */
  ingest(aiSnap, uiaScan = null) {
    const cfg = this._cfg();
    if (!aiSnap) return;

    const now = Date.now();
    const firstSeed = !this.seeded;
    this.seeded = true;

    // 1. ANTIGRAVITY (transcript-based Task Done + multi-question ask_question + pendingTool context)
    const agActive = aiSnap.antigravity?.active || null;
    if (agActive && agActive.id) {
      const prev = this._agState.get(agActive.id) || {
        liveState: agActive.liveState,
        lastCompletedStep: agActive.lastCompletedStep ?? -1,
        lastNotifiedStep: agActive.lastCompletedStep ?? -1,
        sawWorking: agActive.liveState === 'WORKING',
        waitingSinceMs: 0,
        waitingStep: -1,
        waitingMtimeMs: 0,
      };

      const uiaAgGenerating = !!(uiaScan?.antigravity?.generating);
      const uiaAgPrompt = !!(uiaScan?.antigravity?.prompt?.buttons?.length >= 2);
      const hasPendingPrompt = !!(agActive.pendingQuestion?.questions?.length || agActive.pendingToolCall || uiaAgPrompt);
      const hasBgWork = !!(agActive.hasActiveBgTasks || agActive.hasActiveSubagents);
      const hasUnfinishedSteps = typeof agActive.hasUnfinishedSteps === 'boolean'
        ? agActive.hasUnfinishedSteps
        : (Array.isArray(agActive.steps) && agActive.steps.some((s) => s.status === 'in_progress' || s.status === 'pending'));
      const allStepsExplicitlyDone = Array.isArray(agActive.steps)
        && agActive.steps.length > 0
        && !hasUnfinishedSteps;

      const isActivelyWorking = agActive.liveState === 'WORKING'
        || uiaAgGenerating
        || hasBgWork
        || hasPendingPrompt;

      if (isActivelyWorking) {
        prev.sawWorking = true;
        prev.waitingSinceMs = 0;
        prev.waitingStep = -1;
      } else if (!firstSeed && prev.sawWorking && agActive.liveState === 'WAITING_USER') {
        // NEVER fire "Finished!" while checklist still has in_progress/pending sub-tasks unless genuinely stalled >= 75s!
        const blockedByMidPlanSteps = hasUnfinishedSteps && (Number(agActive.ageSec) || 0) < 75;
        if (blockedByMidPlanSteps) {
          prev.waitingSinceMs = 0;
        } else {
          const curStep = typeof agActive.lastCompletedStep === 'number' && agActive.lastCompletedStep >= 0
            ? agActive.lastCompletedStep
            : (agActive.mtimeMs || 0);
          if (curStep !== prev.lastNotifiedStep) {
            const mtimeChanged = !!(agActive.mtimeMs && prev.waitingMtimeMs && agActive.mtimeMs !== prev.waitingMtimeMs);
            if (!prev.waitingSinceMs || prev.waitingStep !== curStep || mtimeChanged) {
              prev.waitingSinceMs = now;
              prev.waitingStep = curStep;
              prev.waitingMtimeMs = agActive.mtimeMs || 0;
            }
            const requiredQuietMs = allStepsExplicitlyDone
              ? this.doneSettleAllStepsDoneMs
              : this.doneSettleMs;
            if ((now - prev.waitingSinceMs) >= requiredQuietMs) {
              prev.sawWorking = false;
              prev.waitingSinceMs = 0;
              prev.waitingStep = -1;
              prev.lastNotifiedStep = curStep;
              if (cfg.enabled && cfg.done) {
                const snippet = agActive.lastAssistantText || agActive.currentFocus || agActive.title || 'Ready for your next instruction.';
                this._emitNewAlert({
                  id: makeId('ag_done'),
                  provider: 'antigravity',
                  providerName: PROVIDER_NAMES.antigravity,
                  kind: 'done',
                  title: 'Antigravity finished your task',
                  titleAr: 'أنتي جرافيتي خلّص التاسك!',
                  body: snippet,
                  actions: [],
                  allowCustomReply: false,
                  source: 'transcript',
                  convId: agActive.id,
                  createdAt: now,
                  resolved: true,
                }, true);
              }
            }
          }
        }
      } else if (agActive.liveState !== 'WAITING_USER') {
        prev.waitingSinceMs = 0;
      }

      // 1b. Detect Live Multi-Choice Question Batch (ask_question with 1..N questions)
      const pq = agActive.pendingQuestion;
      const existingQId = this._questionAlertIds.get(agActive.id);
      if (pq && Array.isArray(pq.questions) && pq.questions.length > 0 && cfg.enabled && cfg.prompts) {
        const qKey = `ag_q_${agActive.id}_${pq.stepIndex}`;
        const existingAlert = existingQId ? this.activeAlerts.get(existingQId) : null;
        const alreadyActive = !!(existingAlert && existingAlert._dedupKey === qKey);

        // Permanently skip if this exact ask_question step was already answered or dismissed!
        if (!alreadyActive && !this._doneQuestionKeys.has(qKey)) {
          if (existingQId) this._resolveAlertInternal(existingQId, 'Updated', false);
          const qAlert = applyQuestionStep({
            id: makeId('ag_q'),
            _dedupKey: qKey,
            provider: 'antigravity',
            providerName: PROVIDER_NAMES.antigravity,
            kind: 'question',
            questions: pq.questions.map((q) => ({
              question: String(q?.question || '').trim(),
              options: Array.isArray(q?.options) ? q.options.map((o) => String(o || '').trim()).filter(Boolean) : [],
              isMultiSelect: !!q?.isMultiSelect,
            })).filter((q) => q.question),
            questionIndex: 0,
            questionTotal: pq.questions.length,
            answeredChoices: [],
            allowCustomReply: true,
            source: 'transcript',
            convId: agActive.id,
            createdAt: now,
            resolved: false,
          }, 0);
          if (qAlert.questions.length > 0) {
            this._questionAlertIds.set(agActive.id, qAlert.id);
            this._emitNewAlert(qAlert, !firstSeed);
          }
        }
      } else if (existingQId && this.activeAlerts.has(existingQId)) {
        // Question batch was answered/closed on PC -> auto-resolve on phone & UI!
        this._resolveAlertInternal(existingQId, 'Answered on PC', true);
      }

      prev.liveState = agActive.liveState;
      if (typeof agActive.lastCompletedStep === 'number' && agActive.lastCompletedStep > prev.lastCompletedStep) {
        prev.lastCompletedStep = agActive.lastCompletedStep;
      }
      this._agState.set(agActive.id, prev);
      while (this._agState.size > 40) {
        this._agState.delete(this._agState.keys().next().value);
      }
    }

    // 2. CLI PROVIDERS (Claude Code / Cowork, Codex CLI, Gemini CLI -> Task Done ONLY on verified end_turn + settle!)
    for (const provId of ['claude', 'chatgpt', 'gemini']) {
      const prov = aiSnap.providers?.[provId];
      const sessions = Array.isArray(prov?.sessions) ? prov.sessions : [];
      for (const s of sessions.slice(0, 3)) {
        const key = `${provId}:${s.id}`;
        const prev = this._cliState.get(key) || {
          liveState: s.liveState,
          sawWorking: s.liveState === 'WORKING' && !s.endedCleanly,
          notifiedTurnId: s.endTurnId || '',
          settledSinceMs: 0,
          settledMtimeMs: 0,
        };
        if (s.liveState === 'WORKING' || !s.endedCleanly) {
          // Only arm sawWorking when genuinely working (NOT already ended!)
          if (s.liveState === 'WORKING' && !s.endedCleanly) prev.sawWorking = true;
          prev.settledSinceMs = 0;
        } else if (!firstSeed && prev.sawWorking && s.endedCleanly === true) {
          const turnSig = s.endTurnId || String(s.mtimeMs || s.tokens?.total || '');
          if (turnSig && turnSig !== prev.notifiedTurnId) {
            // Wait 12 seconds of genuine file-quiet after end_turn so automated sub-steps / follow-ups never spam!
            const mtimeChanged = !!(s.mtimeMs && prev.settledMtimeMs && s.mtimeMs !== prev.settledMtimeMs);
            if (!prev.settledSinceMs || mtimeChanged) {
              prev.settledSinceMs = now;
              prev.settledMtimeMs = s.mtimeMs || 0;
            }
            if ((now - prev.settledSinceMs) >= 12000 && s.ageSec >= 10) {
              prev.notifiedTurnId = turnSig;
              prev.sawWorking = false;
              prev.settledSinceMs = 0;
              if (cfg.enabled && cfg.done) {
                const pName = PROVIDER_NAMES[provId] || provId;
                this._emitNewAlert({
                  id: makeId(`${provId}_cli_done`),
                  provider: provId,
                  providerName: pName,
                  kind: 'done',
                  title: `${pName} finished task`,
                  titleAr: `${pName} خلّص التاسك!`,
                  body: s.title || `${pName} session is ready.`,
                  actions: [],
                  allowCustomReply: false,
                  source: 'cli',
                  createdAt: now,
                  resolved: true,
                }, true);
              }
            }
          }
        }
        prev.liveState = s.liveState;
        this._cliState.set(key, prev);
      }
    }

    // 3. WINDOWS UIA SCAN (Permissions for Antigravity/Claude/ChatGPT/Gemini + Desktop/Browser Generating -> Done)
    if (uiaScan && typeof uiaScan === 'object') {
      const seenUiaKeysNow = new Set();

      for (const provId of ['antigravity', 'claude', 'chatgpt', 'gemini']) {
        const entry = uiaScan[provId] || null;
        const pName = PROVIDER_NAMES[provId] || provId;

        // 3a. Generating -> Done transition for non-Antigravity Desktop / Browser apps
        // STRICT ANTI-FALSE-DONE GUARD:
        //  1) Require 2 consecutive ticks with Stop button visible before arming `generating` (eliminates 1-tick flickers).
        //  2) Only count idle settle ticks when UIA POSITIVELY confirmed the ready composer (`entry.confirmedIdle === true`),
        //     ZERO Stop button, ZERO pending permission prompt, and the verified AI window/tab is visible!
        if (provId !== 'antigravity') {
          const gPrev = this._uiaGenState.get(provId) || { generating: false, genTicks: 0, stopTicks: 0 };
          const isGen = !!(entry && entry.generating);
          const hasPromptNow = !!(entry?.prompt?.buttons?.length >= 2);
          const confirmedIdle = !!(entry && entry.visible && entry.confirmedIdle && !isGen && !hasPromptNow);
          if (isGen) {
            gPrev.genTicks = (gPrev.genTicks || 0) + 1;
            if (gPrev.genTicks >= 2) gPrev.generating = true;
            gPrev.stopTicks = 0;
          } else if (hasPromptNow) {
            gPrev.stopTicks = 0;
          } else if (gPrev.generating && confirmedIdle) {
            gPrev.stopTicks++;
            if (gPrev.stopTicks >= this.uiaStopTicksRequired) {
              gPrev.generating = false;
              gPrev.genTicks = 0;
              gPrev.stopTicks = 0;
              if (!firstSeed && cfg.enabled && cfg.done) {
                const chatTitle = aiSnap.providers?.[provId]?.activeChatTitle || `${pName} finished responding.`;
                this._emitNewAlert({
                  id: makeId(`${provId}_done`),
                  provider: provId,
                  providerName: pName,
                  kind: 'done',
                  title: `${pName} finished responding`,
                  titleAr: `${pName} خلّص الرد!`,
                  body: chatTitle,
                  actions: [],
                  allowCustomReply: false,
                  source: 'uia',
                  createdAt: now,
                  resolved: true,
                }, true);
              }
            }
          } else if (!gPrev.generating) {
            gPrev.genTicks = 0;
          }
          // NOTE: if the user switched tabs / minimized / DOM was busy (confirmedIdle === false),
          // we intentionally do NOT increment stopTicks — zero premature "finished!" alerts!
          this._uiaGenState.set(provId, gPrev);
        }

        // 3b. Live Permission / Approval Prompts (paired Approve + Reject buttons on screen)
        const prompt = entry?.prompt || null;
        const existingPermId = this._uiaPromptIds.get(provId);
        if (prompt && Array.isArray(prompt.buttons) && prompt.buttons.length >= 2 && cfg.enabled && cfg.prompts) {
          // Avoid duplicating if Antigravity already has a live pending ask_question (active OR recently dismissed)
          const agHasPendingQ = provId === 'antigravity' && !!(agActive?.pendingQuestion?.questions?.length);
          const btnSig = prompt.buttons.map((b) => b.label).join('|');
          let bodyText = String(prompt.contextText || '').trim();
          if (provId === 'antigravity' && agActive?.pendingToolCall) {
            const pt = agActive.pendingToolCall;
            const toolLine = pt.detail ? `${pt.name}: ${pt.detail}` : pt.name;
            if (!bodyText || bodyText.length < 10) bodyText = toolLine;
            else if (!bodyText.toLowerCase().includes(pt.name.toLowerCase())) bodyText = `${toolLine} — ${bodyText}`;
          }
          if (!bodyText) bodyText = `${pName} is waiting for your approval on PC.`;

          const pKey = `uia_perm_${provId}_${stableHash(btnSig + '|' + bodyText.slice(0, 64))}`;
          seenUiaKeysNow.add(pKey);
          const alreadyActive = existingPermId && this.activeAlerts.has(existingPermId) && this.activeAlerts.get(existingPermId)._dedupKey === pKey;

          if (!agHasPendingQ && !alreadyActive && !this._dismissedUiaKeys.has(pKey)) {
            if (existingPermId) this._resolveAlertInternal(existingPermId, 'Updated', false);
            const actions = prompt.buttons.slice(0, 5).map((b, idx) => ({
              id: `btn_${idx}`,
              label: String(b.label || '').trim(),
              role: b.role === 'reject' ? 'reject' : 'approve',
              kind: 'button',
            }));
            const permAlert = {
              id: makeId(`${provId}_perm`),
              _dedupKey: pKey,
              provider: provId,
              providerName: pName,
              kind: 'permission',
              title: `${pName} needs permission`,
              titleAr: `${pName} يطلب إذن (Permission)`,
              body: bodyText.slice(0, 260),
              actions,
              allowCustomReply: false,
              source: 'uia',
              createdAt: now,
              resolved: false,
            };
            this._uiaPromptIds.set(provId, permAlert.id);
            this._emitNewAlert(permAlert, !firstSeed);
          }
        } else if (existingPermId && this.activeAlerts.has(existingPermId)) {
          // Permission dialog disappeared on PC -> auto-dismiss on phone & UI!
          this._resolveAlertInternal(existingPermId, 'Handled on PC', false);
        }
      }

      // Clear dismissed UIA signatures ONLY after they genuinely disappear from screen for 2 consecutive scans!
      for (const [pKey, meta] of this._dismissedUiaKeys) {
        if (seenUiaKeysNow.has(pKey)) {
          meta.absentTicks = 0;
        } else {
          meta.absentTicks++;
          if (meta.absentTicks >= 2) {
            this._dismissedUiaKeys.delete(pKey);
          }
        }
      }
    }
  }

  /**
   * Handle official Claude Code Hook POSTs (PermissionRequest / Stop / Notification).
   */
  handleHookEvent(payload = {}) {
    const cfg = this._cfg();
    const hookName = String(payload.hook_event_name || payload.event || '').trim();
    const provider = String(payload.provider || 'claude').toLowerCase();
    const pName = PROVIDER_NAMES[provider] || 'Claude';
    const now = Date.now();

    // Only notify on main session Stop — NEVER fire "finished your task" on SubagentStop while main agent is still working!
    if (hookName === 'Stop') {
      if (cfg.enabled && cfg.done) {
        this._emitNewAlert({
          id: makeId(`${provider}_hook_done`),
          provider,
          providerName: pName,
          kind: 'done',
          title: `${pName} finished your task`,
          titleAr: `${pName} خلّص التاسك!`,
          body: String(payload.message || payload.last_assistant_message || 'Session finished and ready for your review.').slice(0, 240),
          actions: [],
          allowCustomReply: false,
          source: 'hook',
          createdAt: now,
          resolved: true,
        }, true);
      }
      return Promise.resolve({ ok: true });
    }

    if (hookName === 'Notification') {
      if (cfg.enabled && cfg.prompts) {
        this._emitNewAlert({
          id: makeId(`${provider}_hook_notif`),
          provider,
          providerName: pName,
          kind: 'done',
          title: String(payload.title || `${pName} Notification`).slice(0, 90),
          titleAr: String(payload.title || `تنبيه من ${pName}`).slice(0, 90),
          body: String(payload.message || 'Needs your attention on PC.').slice(0, 240),
          actions: [],
          allowCustomReply: false,
          source: 'hook',
          createdAt: now,
          resolved: true,
        }, true);
      }
      return Promise.resolve({ ok: true });
    }

    if (hookName === 'PermissionRequest') {
      if (!cfg.enabled || !cfg.prompts) {
        return Promise.resolve({ ok: true });
      }
      if (this._hookWaiters.size >= 12) {
        return Promise.resolve({ ok: false, error: 'Too many pending hook prompts' });
      }
      const toolName = String(payload.tool_name || 'Tool');
      let toolDetail = '';
      if (payload.tool_input && typeof payload.tool_input === 'object') {
        toolDetail = String(
          payload.tool_input.command
          || payload.tool_input.file_path
          || payload.tool_input.path
          || payload.tool_input.url
          || JSON.stringify(payload.tool_input)
        ).slice(0, 200);
      }
      const alertId = makeId(`${provider}_hook_perm`);
      const alert = {
        id: alertId,
        provider,
        providerName: pName,
        kind: 'permission',
        title: `${pName} requests permission: ${toolName}`,
        titleAr: `${pName} يطلب إذن لتشغيل: ${toolName}`,
        body: toolDetail ? `${toolName}: ${toolDetail}` : `${pName} wants to run ${toolName}`,
        actions: [
          { id: 'allow', label: 'Allow', role: 'approve', kind: 'hook' },
          { id: 'deny', label: 'Deny', role: 'reject', kind: 'hook' },
        ],
        allowCustomReply: false,
        source: 'hook',
        createdAt: now,
        resolved: false,
      };
      this._emitNewAlert(alert, true);

      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          this._hookWaiters.delete(alertId);
          this._resolveAlertInternal(alertId, 'Timed out', false);
          resolve({});
        }, 120000);
        this._hookWaiters.set(alertId, { resolve, timer });
      });
    }

    return Promise.resolve({ ok: true });
  }

  /**
   * Trigger a harmless interactive test alert so the user can verify Android push + in-app UI!
   */
  triggerTestAlert(kind = 'permission') {
    const now = Date.now();
    if (kind === 'done') {
      const alert = {
        id: makeId('test_done'),
        provider: 'antigravity',
        providerName: 'Antigravity',
        kind: 'done',
        title: 'Antigravity finished your task (Test)',
        titleAr: 'أنتي جرافيتي خلّص التاسك! (تجربة)',
        body: 'Test alert from Knit — you will receive this instantly whenever an AI finishes working.',
        actions: [],
        allowCustomReply: false,
        source: 'test',
        createdAt: now,
        resolved: true,
      };
      this._emitNewAlert(alert, true);
      return alert;
    }

    if (kind === 'question') {
      const alert = applyQuestionStep({
        id: makeId('test_q'),
        provider: 'antigravity',
        providerName: 'Antigravity',
        kind: 'question',
        questions: [
          {
            question: 'Which mode do you want to run? (Tap any option below to test!)',
            options: ['(Recommended) Fast Local Mode', 'Full Deep Verification Mode'],
            isMultiSelect: false,
          },
          {
            question: 'Should Knit auto-save logs after finishing?',
            options: ['(Recommended) Yes, save logs', 'No, keep clean'],
            isMultiSelect: false,
          },
        ],
        questionIndex: 0,
        questionTotal: 2,
        answeredChoices: [],
        allowCustomReply: true,
        source: 'test',
        createdAt: now,
        resolved: false,
      }, 0);
      this._emitNewAlert(alert, true);
      return alert;
    }

    const alert = {
      id: makeId('test_perm'),
      provider: 'antigravity',
      providerName: 'Antigravity',
      kind: 'permission',
      title: 'Antigravity needs permission (Test)',
      titleAr: 'أنتي جرافيتي يطلب إذن Permission (تجربة)',
      body: 'Run command: npm run test — Tap Approve or Reject to verify Knit remote response!',
      actions: [
        { id: 'act_0', label: 'Accept', role: 'approve', kind: 'button' },
        { id: 'act_1', label: 'Reject', role: 'reject', kind: 'button' },
      ],
      allowCustomReply: false,
      source: 'test',
      createdAt: now,
      resolved: false,
    };
    this._emitNewAlert(alert, true);
    return alert;
  }

  /**
   * User clicked an action button, picked an option, skipped to next question, or sent a custom reply!
   */
  async respondToAlert(alertId, { actionId = '', label = '', customReply = '', focusOnly = false } = {}) {
    const alert = this.activeAlerts.get(alertId);
    if (!alert) {
      return { ok: false, error: 'Alert already resolved or expired' };
    }

    // Manual jump to next question if user already answered Q1 on PC
    if (actionId === '__next_question__' && alert.kind === 'question' && Array.isArray(alert.questions)) {
      const nextIdx = (alert.questionIndex || 0) + 1;
      if (nextIdx < alert.questions.length) {
        applyQuestionStep(alert, nextIdx);
        this.onStateChanged(this.getState());
        this.onNewAlert(alert);
        return {
          ok: true,
          hasNextQuestion: true,
          nextQuestionIndex: nextIdx,
          questionTotal: alert.questionTotal,
          alert,
        };
      }
      this._resolveAlertInternal(alertId, 'Skipped', true);
      return { ok: true, clickedLabel: 'Skipped' };
    }

    const pickedAction = (alert.actions || []).find((a) => (actionId && a.id === actionId) || (label && a.label === label)) || null;
    const finalLabel = pickedAction?.label || label || customReply || 'Done';
    const totalQuestions = (alert.kind === 'question' && Array.isArray(alert.questions)) ? alert.questions.length : 1;
    const curQIdx = alert.questionIndex || 0;
    const hasNextQ = alert.kind === 'question' && (curQIdx + 1) < totalQuestions;

    // Test alert -> step cleanly through multi-question wizard or resolve without touching PC windows
    if (alert.source === 'test') {
      if (hasNextQ) {
        alert.answeredChoices = alert.answeredChoices || [];
        alert.answeredChoices.push(finalLabel);
        applyQuestionStep(alert, curQIdx + 1);
        this.onStateChanged(this.getState());
        this.onNewAlert(alert);
        return {
          ok: true,
          test: true,
          hasNextQuestion: true,
          nextQuestionIndex: curQIdx + 1,
          questionTotal: totalQuestions,
          clickedLabel: finalLabel,
          alert,
        };
      }
      const summary = alert.answeredChoices?.length ? [...alert.answeredChoices, finalLabel].join(' • ') : finalLabel;
      this._resolveAlertInternal(alertId, summary, true);
      return { ok: true, test: true, clickedLabel: finalLabel };
    }

    // Official Claude Code Hook waiter -> resolve immediately with allow/deny!
    if (alert.source === 'hook' && this._hookWaiters.has(alertId)) {
      const waiter = this._hookWaiters.get(alertId);
      clearTimeout(waiter.timer);
      this._hookWaiters.delete(alertId);
      const isApprove = pickedAction ? pickedAction.role === 'approve' : /allow|accept|yes|run|approve/i.test(finalLabel);
      waiter.resolve({
        hookSpecificOutput: {
          hookEventName: 'PermissionRequest',
          decision: { behavior: isApprove ? 'allow' : 'deny' },
        },
      });
      this._resolveAlertInternal(alertId, finalLabel, true);
      return { ok: true, method: 'hook', clickedLabel: finalLabel };
    }

    if (!this.winBridge || !this.winBridge.ready) {
      return { ok: false, error: 'WinBridge not ready' };
    }

    // Execute SILENTLY IN BACKGROUND via Windows UIA / PostMessage (never pops window over games!)
    const params = {
      provider: alert.provider,
      focusOnly: !!focusOnly,
      isLastQuestion: !hasNextQ,
      submitAfter: !hasNextQ && !alert.multiSelect,
    };
    if (customReply && customReply.trim()) {
      params.customReply = customReply.trim();
      if (alert.kind === 'question') params.optionText = '__other__';
    } else if (alert.kind === 'question' || pickedAction?.kind === 'option') {
      params.optionText = finalLabel;
    } else {
      params.buttonLabel = finalLabel;
    }

    const res = await this.winBridge.actAiPrompt(params).catch((e) => ({ ok: false, error: e.message }));
    if (res && res.ok) {
      if (hasNextQ) {
        // Advance smoothly from Question i -> Question i+1 and push fresh notification for the next question!
        alert.answeredChoices = alert.answeredChoices || [];
        alert.answeredChoices.push(res.clickedLabel || finalLabel);
        applyQuestionStep(alert, curQIdx + 1);
        this.onStateChanged(this.getState());
        this.onNewAlert(alert);
        return {
          ok: true,
          method: res.method || 'uia_bg',
          hasNextQuestion: true,
          nextQuestionIndex: curQIdx + 1,
          questionTotal: totalQuestions,
          clickedLabel: res.clickedLabel || finalLabel,
          alert,
        };
      }
      const summary = alert.answeredChoices?.length
        ? [...alert.answeredChoices, res.clickedLabel || finalLabel].join(' • ')
        : (res.clickedLabel || finalLabel);
      this._resolveAlertInternal(alertId, summary, true);
      return { ok: true, method: res.method || 'uia_bg', clickedLabel: res.clickedLabel || finalLabel };
    }

    return { ok: false, error: res?.error || 'Could not click prompt in background' };
  }

  dismissAlert(alertId) {
    if (this._hookWaiters.has(alertId)) {
      const waiter = this._hookWaiters.get(alertId);
      clearTimeout(waiter.timer);
      this._hookWaiters.delete(alertId);
      waiter.resolve({});
    }
    const ok = this._resolveAlertInternal(alertId, 'Dismissed', true);
    if (!ok) {
      const before = this.history.length;
      this.history = this.history.filter((h) => h.id !== alertId);
      if (this.history.length !== before) {
        this.onStateChanged(this.getState());
        return true;
      }
    }
    return ok;
  }

  clearHistory() {
    this.history = [];
    this.onStateChanged(this.getState());
  }
}
