            function renderTarget() {
                const { color, shape } = state.target;
                els.targetShapeBox.dataset.color = isShapeMode()
                    ? "neutral"
                    : color.name;
                renderMiniShape(els.targetShape, shape, null);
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
                const { cols } = getBoardDimensions(state.sessionRound);
                els.board.style.setProperty("--cols", cols);
                els.board.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
                els.board.style.gridTemplateRows = `repeat(${cols}, minmax(0, 1fr))`;
                els.board.classList.toggle("shape-mode", isShapeMode());
                const frag = document.createDocumentFragment();
                state.items.forEach((item) => {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.className = "tile";
                    button.setAttribute("role", "gridcell");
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
                const { cols } = getBoardDimensions(state.sessionRound);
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
                } else {
                    state.wrong += 1;
                    state.roundWrong += 1;
                    state.flowStreak = 0;
                    updateFlowBadge();
                    if (typeof window.insights === "function") {
                        const { cols } = getBoardDimensions(state.sessionRound);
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
                }

                updateHUD();
                updateGameNote();

                if (state.targetsRemaining === 0) {
                    completeRound();
                }
            }

            function carriedTimeText(seconds) {
                return state.language === "ta"
                    ? `+${seconds} நொடி ${getLang().carriedNext}`
                    : `+${seconds}s ${getLang().carriedNext}`;
            }

            function updateGameNote() {
                if (!els.gameNoteText) return;
                const t = getLang();
                const hint =
                    state.sessionRound === 1 &&
                    state.hits === 0 &&
                    state.running &&
                    !state._roundCleared;
                const carried =
                    state._roundCleared && state.bonusSeconds > 0
                        ? ` ${carriedTimeText(state.bonusSeconds)}.`
                        : "";
                els.gameNoteText.textContent = state._roundCleared
                    ? t.roundCleared + carried
                    : hint
                      ? t.firstHint
                      : t.gameNote;
                const note = els.gameNoteText.closest(".game-note");
                if (note) {
                    note.classList.toggle("is-cleared", !!state._roundCleared);
                }
            }

            function updateHUD() {
                const remaining = state.targetsRemaining;
                const levelText = formatLevelChip(state.sessionRound);
                els.roundValue.textContent = levelText;
                if (els.levelChip) els.levelChip.textContent = levelText;
                if (els.bonusChip) {
                    const b = state._roundBonus || 0;
                    els.bonusChip.hidden = !b;
                    els.bonusChip.textContent = b
                        ? state.language === "ta"
                            ? `+${b} நொடி`
                            : `+${b}s`
                        : "";
                    els.bonusChip.title = b ? carriedTimeText(b) : "";
                    els.bonusChip.setAttribute(
                        "aria-label",
                        b ? carriedTimeText(b) : "",
                    );
                }
                els.scoreValue.textContent = state.score;
                els.hitsValue.textContent = state.hits;
                els.wrongValue.textContent = state.wrong;
                els.remainingValue.textContent = remaining;
                els.targetRemaining.textContent = `${remaining} ${getLang().left}`;
                els.timeText.textContent = Math.ceil(state.timeLeft);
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
                state.roundWrong = 0;
                state.flowStreak = 0;
                state.bestFlowStreak = 0;
                state.lastRoundWrong = 0;
                state.targetBias = 0;
                state._roundCleared = false;
                state.lastSession = null;
                els.boardWrapper?.classList.remove("round-clear");
                updateFlowBadge();
                state._sessionCloseSent = false;
                state._roundTiming = { lastAt: null, fast: 0, mid: 0, slow: 0 };
                syncDifficultyButtons();
                if (typeof window.insights === "function")
                    window.insights(
                        "calm:session_start",
                        `${state.difficulty}:${state.mode}:${state.language}`,
                    );
                beginRound();
            }

