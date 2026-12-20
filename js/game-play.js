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
                if (state._reshuffling) {
                    reportTapDrop("shuffle");
                    return;
                }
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
            // Arc Toss reshuffle: open tiles fly along a shallow upward
            // bezier arc to their new cell, staggered radially from the
            // tapped origin, while the clock is frozen for the beat. Beat
            // length comes from config.shuffleDuration (longer low levels,
            // snappier high levels). Reduced-motion keeps a shorter,
            // un-rotated slide so the state change stays legible.
            function arcBeatFor(config, reduced) {
                const baseMs = Math.max(
                    200,
                    Math.round(config && config.shuffleDuration) || 560,
                );
                if (reduced) {
                    return {
                        duration: Math.max(160, Math.round(baseMs * 0.46)),
                        stagger: Math.max(2, Math.round(baseMs * 0.007)),
                        maxDelay: Math.max(16, Math.round(baseMs * 0.055)),
                        rotate: 0,
                        bulge: 0.35,
                    };
                }
                return {
                    duration: baseMs,
                    stagger: Math.max(6, Math.round(baseMs * 0.02)),
                    maxDelay: Math.max(40, Math.round(baseMs * 0.16)),
                    rotate: 1,
                    bulge: 1,
                };
            }

            function arcFrames(dx, dy, dist, rotateFactor, bulgeFactor) {
                const p0 = { x: dx, y: dy };
                const mx = dx / 2, my = dy / 2;
                let nx = -dy, ny = dx;
                const len = Math.hypot(nx, ny) || 1;
                nx /= len; ny /= len;
                if (ny > 0) { nx = -nx; ny = -ny; }
                const amp = Math.min(40, 16 + dist * 0.16) * bulgeFactor;
                const px = mx + nx * amp;
                const py = my + ny * amp;
                const rot = Math.max(-10, Math.min(10, (dx - dy) * 0.025)) * rotateFactor;
                const frames = 11;
                const keys = [];
                for (let i = 0; i <= frames; i++) {
                    const u = i / frames;
                    const k = 1 - u;
                    const x = k * k * p0.x + 2 * k * u * px;
                    const y = k * k * p0.y + 2 * k * u * py;
                    const scale = 0.9 + 0.18 * Math.sin(Math.PI * u);
                    keys.push({
                        offset: +u.toFixed(3),
                        transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${scale.toFixed(3)}) rotate(${(rot * Math.sin(Math.PI * u)).toFixed(2)}deg)`,
                        opacity: i === 0 ? 0.55 : 1,
                    });
                }
                return keys;
            }

            function tilesShuffledText(remaining) {
                const t = getLang();
                return state.language === "ta"
                    ? `↻ ஓடுகள் கலைக்கப்பட்டன — ${remaining} ${t.left}`
                    : `↻ Tiles shuffled — ${remaining} ${t.left}`;
            }

            function tilesShufflingText(remaining) {
                const t = getLang();
                return state.language === "ta"
                    ? `↻ ஓடுகள் கலைக்கப்படும் — ${remaining} ${t.left}`
                    : `↻ Shuffling — ${remaining} ${t.left}`;
            }

            function clearReshuffleFeedback() {
                clearTimeout(state._reshuffleTimer);
                clearTimeout(state._telegraphTimer);
                state._telegraphTimer = null;
                state._reshuffling = false;
                els.boardWrapper?.classList.remove(
                    "reshuffling",
                    "tiles-moved",
                    "shuffle-soon",
                );
                els.board?.removeAttribute("aria-busy");
                els.gameNoteText
                    ?.closest(".game-note")
                    ?.classList.remove("is-shuffled");
            }

            // Announce the shuffle before anything moves. From the moment the
            // roll decides to shuffle, taps are blocked, open tiles quiver in
            // place and the note says so; only after the telegraph do the
            // tiles change cells and fly. The clock is frozen for the warning
            // as well as for the flight.
            function reshuffleRemainingTiles(originIndex) {
                const open = state.items.filter((item) => !item.done);
                if (open.length < 2) return;
                const reduced = Boolean(
                    window.matchMedia &&
                        window.matchMedia("(prefers-reduced-motion: reduce)")
                            .matches,
                );
                const telegraphMs = reduced ? 120 : 320;
                state._reshuffling = true;
                els.boardWrapper?.classList.add("reshuffling", "shuffle-soon");
                els.board?.setAttribute("aria-busy", "true");
                state.startedAt += telegraphMs;
                state._roundPausedMs =
                    (state._roundPausedMs || 0) + telegraphMs;
                els.gameNoteText.textContent = tilesShufflingText(
                    state.targetsRemaining,
                );
                els.gameNoteText
                    .closest(".game-note")
                    ?.classList.add("is-shuffled");
                playSfx("pick.reroll");
                clearTimeout(state._telegraphTimer);
                state._telegraphTimer = setTimeout(() => {
                    state._telegraphTimer = null;
                    if (!state.running || state.ended) {
                        clearReshuffleFeedback();
                        return;
                    }
                    beginReshuffle(originIndex, reduced);
                }, telegraphMs);
            }

            function beginReshuffle(originIndex, reduced) {
                els.boardWrapper?.classList.remove("shuffle-soon");
                const open = state.items.filter((item) => !item.done);
                const beat = arcBeatFor(state.levelConfig, reduced);
                const cols = getBoardDimensions().cols;
                const oldCell = new Map();
                state.items.forEach((item, index) => oldCell.set(item.id, index));
                const originCell =
                    Number.isInteger(originIndex) && originIndex >= 0
                        ? originIndex
                        : Math.floor(state.items.length / 2);
                const originRow = Math.floor(originCell / cols);
                const originCol = originCell % cols;

                const before = new Map();
                els.board.querySelectorAll(".tile").forEach((el) => {
                    before.set(el.dataset.id, el.getBoundingClientRect());
                });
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

                const canAnimate = typeof Element.prototype.animate === "function";
                let maxEnd = beat.duration + beat.maxDelay;
                if (canAnimate) {
                    let highest = beat.duration;
                    els.board.querySelectorAll(".tile").forEach((el) => {
                        if (el.classList.contains("done")) return;
                        const prev = before.get(el.dataset.id);
                        if (!prev) return;
                        const box = el.getBoundingClientRect();
                        const dx = prev.left - box.left;
                        const dy = prev.top - box.top;
                        const cell = oldCell.get(el.dataset.id);
                        const row = Math.floor((cell == null ? 0 : cell) / cols);
                        const col = (cell == null ? 0 : cell) % cols;
                        const delay = Math.min(
                            beat.maxDelay,
                            Math.round(
                                Math.hypot(row - originRow, col - originCol) *
                                    beat.stagger,
                            ),
                        );
                        const dist = Math.hypot(dx, dy);
                        const anim = el.animate(
                            arcFrames(dx, dy, dist, beat.rotate, beat.bulge),
                            {
                                duration: beat.duration,
                                delay,
                                easing: "cubic-bezier(0.2, 0.8, 0.25, 1)",
                                fill: "both",
                            },
                        );
                        anim.onfinish = () => {
                            try { anim.cancel(); } catch (_) {}
                        };
                        highest = Math.max(highest, delay + beat.duration);
                    });
                    maxEnd = highest;
                } else {
                    els.boardWrapper?.classList.add("tiles-moved");
                }

                // Freeze the clock and keep taps blocked for the whole flight.
                const pauseMs = Math.max(120, Math.round(maxEnd + 30));
                state._reshuffling = true;
                els.board.setAttribute("aria-busy", "true");
                state.startedAt += pauseMs;
                state._roundPausedMs = (state._roundPausedMs || 0) + pauseMs;
                els.gameNoteText.textContent = tilesShuffledText(
                    state.targetsRemaining,
                );

                clearTimeout(state._reshuffleTimer);
                state._reshuffleTimer = setTimeout(() => {
                    state._reshuffling = false;
                    els.boardWrapper?.classList.remove("reshuffling", "tiles-moved");
                    els.board?.removeAttribute("aria-busy");
                    els.gameNoteText
                        .closest(".game-note")
                        ?.classList.remove("is-shuffled");
                    if (state.running && !state.ended && !state._roundCleared) {
                        updateGameNote();
                    }
                }, pauseMs);
            }

            function maybeReshuffleAfterHit(originIndex) {
                const config = state.levelConfig;
                if (!config || !(config.reshuffleEvery > 0)) return;
                if (state.targetsRemaining <= 0) return;
                if (rollReshuffle(config)) {
                    reshuffleRemainingTiles(originIndex);
                }
            }

            function maybeReshuffleAfterMiss(originIndex) {
                const config = state.levelConfig;
                if (!config || !config.reshuffleOnWrong) return;
                if (state.targetsRemaining <= 0) return;
                if (rollReshuffle(config)) {
                    reshuffleRemainingTiles(originIndex);
                }
            }

            function handleTileClick(id, tileEl) {
                if (!state.running || state.ended || state.paused) return;
                if (state._reshuffling) return;

                const item = state.itemMap.get(id);
                if (!item || item.done) return;

                if (item.isTarget) {
                    item.done = true;
                    state.hits += 1;
                    state.targetsRemaining -= 1;
                    state.score += 10;
                    tileEl.classList.add("correct", "done");
                    setTimeout(() => tileEl.classList.remove("correct"), 280);
                    // The clearing tap hands over to round.clear instead of
                    // stacking two attacks on the same frame.
                    if (state.targetsRemaining > 0) {
                        const done = Math.max(
                            0,
                            state.targetCount - state.targetsRemaining - 1,
                        );
                        playSfx("game.good", {
                            rate: 1 + Math.min(done, 5) * 0.045,
                        });
                    }
                    recordCorrectGap();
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
                    playSfx("game.wrong");
                }

                updateHUD();
                updateGameNote();

                const originIndex = state.items.indexOf(item);
                if (state.targetsRemaining === 0) {
                    completeRound();
                } else if (item.isTarget) {
                    maybeReshuffleAfterHit(originIndex);
                } else {
                    maybeReshuffleAfterMiss(originIndex);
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
                playSfx("session.start");
                if (typeof window.insights === "function") {
                    window.insights(
                        "calm:session_start",
                        `${state.difficulty}:${state.mode}:${state.language}:${state.grid}:${formatCode()}:${formatDurationField()}`,
                    );
                    // Emitted once per game with the game id attached, so a
                    // level or session can be counted against the sound state
                    // it actually ran with.
                    window.insights("calm:sound", state.soundOn ? "on" : "off");
                }
                beginRound();
            }

