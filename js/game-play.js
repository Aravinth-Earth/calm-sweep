            function renderTarget() {
                const { color, shape } = state.target;
                els.targetShapeBox.dataset.color = isShapeMode()
                    ? "neutral"
                    : color.name;
                renderMiniShape(els.targetShape, shape, null);
                const label = isShapeMode()
                    ? `${getLang().targetSymbol}: ${shapeName(shape)}`
                    : `${getLang().targetSymbol}: ${colorName(color)} ${shapeName(shape)}`;
                els.targetShapeBox.setAttribute("aria-label", label);
                els.targetShapeBox.title = label;
            }

            function syncDifficultyButtons() {
                const buttons = els.difficultyButtons?.querySelectorAll(
                    "[data-difficulty]",
                );
                buttons?.forEach((btn) => {
                    const active = btn.dataset.difficulty === state.difficulty;
                    btn.classList.toggle("active", active);
                    btn.setAttribute("aria-pressed", String(active));
                });
            }

            function renderBoard() {
                els.board.innerHTML = "";
                const { cols } = getBoardDimensions();
                els.board.style.setProperty("--cols", cols);
                els.board.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
                els.board.style.gridTemplateRows = `repeat(${cols}, minmax(0, 1fr))`;
                els.board.classList.toggle("shape-mode", isShapeMode());
                const frag = document.createDocumentFragment();
                state.items.forEach((item) => {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.className = "tile";
                    button.setAttribute(
                        "aria-label",
                        isShapeMode()
                            ? `${shapeName(item.shape)}`
                            : `${colorName(item.color)} ${shapeName(item.shape)}`,
                    );
                    button.dataset.id = item.id;
                    button.dataset.e = "calm:tile";
                    button.dataset.color = isShapeMode()
                        ? "neutral"
                        : item.color.name;
                    button.innerHTML = createShapeSVG(item.shape, null);
                    frag.appendChild(button);
                });
                els.board.appendChild(frag);
                updateHUD();
            }

            function reportTapDrop(reason) {
                if (typeof window.insights !== "function") return;
                const { cols } = getBoardDimensions();
                window.insights(
                    "calm:tap_drop",
                    `${reason}:${insightField(state.sessionRound, 99)}:${cols}`,
                );
            }

            // One entry point for pointer presses and keyboard activation.
            function onBoardPress(tile) {
                if (!state.running || state.ended || state.paused) {
                    // Presses during the 850ms round-clear transition are real
                    // taps that the game cannot use yet.
                    if (state._roundCleared) reportTapDrop("late");
                    return;
                }
                if (!tile) {
                    reportTapDrop("miss");
                    return;
                }
                const item = state.itemMap.get(tile.dataset.id);
                if (!item || item.done) {
                    reportTapDrop("done");
                    return;
                }
                handleTileClick(tile.dataset.id, tile);
            }

            // Shuffle the still-open tiles among their cells. Finished
            // targets and their DOM nodes stay where they are; only open
            // tiles change cells, so positional memory stops being enough
            // once the level unlocks reshuffling.
            function reshuffleRemainingTiles() {
                const open = state.items.filter((item) => !item.done);
                if (open.length < 2) return;
                shuffle(open);
                let next = 0;
                state.items = state.items.map((item) =>
                    item.done ? item : open[next++],
                );
                const byId = new Map();
                els.board.querySelectorAll(".tile").forEach((el) => {
                    byId.set(el.dataset.id, el);
                });
                const frag = document.createDocumentFragment();
                state.items.forEach((item) => {
                    const el = byId.get(item.id);
                    if (el) frag.appendChild(el);
                });
                els.board.appendChild(frag);
                els.boardWrapper?.classList.remove("tiles-moved");
                requestAnimationFrame(() => {
                    els.boardWrapper?.classList.add("tiles-moved");
                });
                setTimeout(
                    () => els.boardWrapper?.classList.remove("tiles-moved"),
                    280,
                );
                playTone(520, 0.02, "sine");
            }

            function maybeReshuffleAfterHit() {
                const config = state.levelConfig;
                if (!config || !(config.reshuffleEvery > 0)) return;
                if (state.targetsRemaining <= 0) return;
                if (rollReshuffle(config)) reshuffleRemainingTiles();
            }

            function maybeReshuffleAfterMiss() {
                const config = state.levelConfig;
                if (!config || !config.reshuffleOnWrong) return;
                if (state.targetsRemaining <= 0) return;
                if (rollReshuffle(config)) reshuffleRemainingTiles();
            }

            function handleTileClick(id, tileEl) {
                if (!state.running || state.ended || state.paused) return;

                const item = state.itemMap.get(id);
                if (!item || item.done) return;

                if (item.isTarget) {
                    item.done = true;
                    state.hits += 1;
                    state.targetsRemaining -= 1;
                    state.score += 10;
                    tileEl.classList.add("correct", "done");
                    setTimeout(() => tileEl.classList.remove("correct"), 280);
                    playTone(720, 0.03, "sine");
                    haptic(8);
                    recordCorrectGap();
                    maybeReshuffleAfterHit();
                } else {
                    state.wrong += 1;
                    state.roundWrong += 1;
                    state._maxRoundWrong = Math.max(
                        state._maxRoundWrong || 0,
                        state.roundWrong,
                    );
                    state.flowStreak = 0;
                    updateFlowBadge();
                    if (typeof window.insights === "function") {
                        const { cols } = getBoardDimensions();
                        const idx = state.items.indexOf(item);
                        if (idx >= 0) {
                            const row = Math.floor(idx / cols) + 1;
                            const col = (idx % cols) + 1;
                            window.insights(
                                "calm:wrong_tap",
                                `${cols}x${cols}:${row}:${col}`,
                            );
                        }
                    }
                    state.score = Math.max(0, state.score - 3);
                    state.timeLeft = Math.max(0, state.timeLeft - 1);
                    state.startedAt -= 1000;
                    tileEl.classList.remove("wrong");
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => {
                            tileEl.classList.add("wrong");
                        });
                    });
                    setTimeout(() => tileEl.classList.remove("wrong"), 260);
                    playTone(220, 0.04, "triangle");
                    haptic(14);
                    maybeReshuffleAfterMiss();
                }

                updateHUD();
                updateGameNote();

                if (state.targetsRemaining === 0) {
                    completeRound();
                }
            }

            function carriedTimeText(seconds) {
                const shown = fmtSeconds1(seconds);
                return state.language === "ta"
                    ? `+${shown} நொடி ${getLang().carriedNext}`
                    : `+${shown}s ${getLang().carriedNext}`;
            }

            function bankedTimeText(seconds) {
                const shown = fmtSeconds1(seconds);
                return state.language === "ta"
                    ? `+${shown} நொடி ${getLang().banked}`
                    : `+${shown}s ${getLang().banked}`;
            }

            function updateGameNote() {
                if (!els.gameNoteText) return;
                const t = getLang();
                const cleared = !!state._roundCleared;
                if (cleared) {
                    // The break card carries the insights; the note behind it
                    // only names the cleared level.
                    els.gameNoteText.textContent = tpl(t.levelCleared, {
                        level: state.sessionRound,
                    });
                } else {
                    const hint =
                        state.sessionRound === 1 &&
                        state.hits === 0 &&
                        state.running;
                    els.gameNoteText.textContent = hint
                        ? t.firstHint
                        : t.gameNote;
                }
                const note = els.gameNoteText.closest(".game-note");
                if (note) {
                    note.classList.toggle("is-cleared", cleared);
                }
            }

            function timerSecondsLabel(seconds) {
                return seconds === 1
                    ? `${seconds} ${getLang().secondLeft}`
                    : `${seconds} ${getLang().secondsLeft}`;
            }

            function updateHUD() {
                const remaining = state.targetsRemaining;
                const levelText = formatLevelChip(state.sessionRound);
                els.roundValue.textContent = levelText;
                if (els.levelChip) {
                    els.levelChip.textContent = levelText;
                    els.levelChip.setAttribute(
                        "aria-label",
                        levelAriaText(state.sessionRound),
                    );
                }
                const bonus = state._roundBonus || 0;
                const showBonus = bonus > 0 && !state._roundCleared;
                if (els.bonusChip) {
                    els.bonusChip.hidden = !showBonus;
                    els.bonusChip.textContent = showBonus
                        ? state.language === "ta"
                            ? `+${fmtSeconds1(bonus)} நொடி`
                            : `+${fmtSeconds1(bonus)}s`
                        : "";
                    const bonusTitle = showBonus
                        ? isNonstopFormat()
                            ? bankedTimeText(bonus)
                            : carriedTimeText(bonus)
                        : "";
                    els.bonusChip.title = bonusTitle;
                    els.bonusChip.setAttribute("aria-label", bonusTitle);
                }
                els.scoreValue.textContent = state.score;
                els.hitsValue.textContent = state.hits;
                els.wrongValue.textContent = state.wrong;
                els.remainingValue.textContent = remaining;
                if (els.targetCountNum) {
                    els.targetCountNum.textContent = remaining;
                }
                if (els.targetCountUnit) {
                    els.targetCountUnit.textContent = getLang().left;
                }
                if (els.targetCountStatus) {
                    els.targetCountStatus.textContent = `${remaining} ${getLang().left}`;
                }
                const shown = Math.ceil(state.timeLeft);
                els.timeText.textContent = shown;
                if (els.ring) {
                    els.ring.dataset.digits = String(String(shown).length);
                    els.ring.classList.toggle("is-low", state.timeLeft <= 9);
                    els.ring.setAttribute(
                        "aria-label",
                        timerSecondsLabel(shown),
                    );
                }
                const p = Math.max(0, state.timeLeft / state.roundDuration);
                els.ringProgress.style.strokeDasharray = CIRC;
                els.ringProgress.style.strokeDashoffset = CIRC * (1 - p);
                state._lastP = p;
                state._lastHudUpdate = performance.now();
            }

            // Insight values are sanitised to 32 chars: floor, clamp and drop
            // anything non-finite so a field can never grow past its budget.
            function insightField(value, max) {
                const n = Math.floor(Number(value));
                return Number.isFinite(n) ? Math.max(0, Math.min(n, max)) : 0;
            }

            // The per-game id lives only in memory for this game. It is read
            // by the tracker when each event is posted, and retired here when
            // the game ends (timeout, home, restart or tab close).
            function reportGameEnd(reason) {
                if (!state.gameId || state._gameEndedSent) return;
                state._gameEndedSent = true;
                const seconds = Math.max(
                    0,
                    Math.floor(
                        (performance.now() - (state._gameStartedAt || performance.now())) /
                            1000,
                    ),
                );
                if (typeof window.insights === "function") {
                    window.insights(
                        "calm:game_end",
                        `${state.grid}:${reason}:${insightField(state.roundsCleared, 999)}:${insightField(state.sessionRound, 999)}:${insightField(seconds, 9999)}:${formatCode()}:${formatDurationField()}`,
                    );
                }
                state.gameId = null;
                try {
                    window.__insightsGameId = "";
                } catch (_) {}
            }

            function newGameId() {
                if (window.crypto?.randomUUID) return window.crypto.randomUUID();
                // UUID-shaped fallback for contexts without randomUUID.
                const hex = (n) => {
                    let out = "";
                    for (let i = 0; i < n; i++)
                        out += Math.floor(Math.random() * 16).toString(16);
                    return out;
                };
                return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
            }

            // Aggregate correct-tap gaps inside the round; round_done reports
            // them once, so there is no per-tap insights() call.
            function recordCorrectGap() {
                const now = performance.now();
                const timing = state._roundTiming;
                const from = timing.lastAt ?? state._roundStartedAt;
                const gap = now - from;
                if (gap < 500) timing.fast += 1;
                else if (gap < 1500) timing.mid += 1;
                else timing.slow += 1;
                timing.lastAt = now;
            }

            function startSession() {
                clearTimer();
                clearAdvance();
                state.running = false;
                state.ended = false;
                state.sessionRound = 1;
                state.roundsCleared = 0;
                state.score = 0;
                state.hits = 0;
                state.wrong = 0;
                state.bonusSeconds = 0;
                state._roundBonus = 0;
                state.roundWrong = 0;
                state.flowStreak = 0;
                state.bestFlowStreak = 0;
                state.lastRoundWrong = 0;
                state.targetBias = 0;
                state._roundCleared = false;
                state.lastSession = null;
                state.sessionStartedAt = Date.now();
                state._pausedMs = 0;
                state._pausedAt = 0;
                state._roundPausedMs = 0;
                state._playMs = 0;
                state._timeSaved = 0;
                state._bestLevelPace = null;
                state._maxRoundWrong = 0;
                state.awaitingNext = false;
                if (typeof closeLevelBreak === "function") closeLevelBreak();
                els.boardWrapper?.classList.remove("round-clear");
                if (els.bonusChip) {
                    els.bonusChip.hidden = true;
                    els.bonusChip.textContent = "";
                    els.bonusChip.title = "";
                    els.bonusChip.setAttribute("aria-label", "");
                }
                updateFlowBadge();
                state._sessionCloseSent = false;
                state._gameEndedSent = false;
                state.gameId = newGameId();
                state._gameStartedAt = performance.now();
                try {
                    window.__insightsGameId = state.gameId;
                } catch (_) {}
                state._roundTiming = { lastAt: null, fast: 0, mid: 0, slow: 0 };
                syncDifficultyButtons();
                if (typeof window.insights === "function")
                    window.insights(
                        "calm:session_start",
                        `${state.difficulty}:${state.mode}:${state.language}:${state.grid}:${formatCode()}:${formatDurationField()}`,
                    );
                beginRound();
            }

