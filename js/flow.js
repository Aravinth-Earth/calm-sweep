            function closeLevelBreak() {
                state.awaitingNext = false;
                if (els.levelBreak) {
                    els.levelBreak.hidden = true;
                    els.levelBreak.classList.remove("active");
                }
                if (els.boardWrapper) els.boardWrapper.inert = false;
                if (els.gameActions) els.gameActions.inert = false;
                if (els.pauseBtn) els.pauseBtn.disabled = false;
                if (els.restartBtn) els.restartBtn.disabled = false;
                if (els.backBtn) els.backBtn.disabled = false;
                if (els.statsToggleBtn) els.statsToggleBtn.disabled = false;
            }

            function renderLevelBreak() {
                const t = getLang();
                const level = state.sessionRound;
                const pace = state._lastLevelPace;
                if (els.levelBreakTitle) {
                    els.levelBreakTitle.textContent = tpl(t.levelCleared, {
                        level,
                    });
                }
                if (els.levelBreakPace) {
                    const hasPace =
                        pace !== null &&
                        pace !== undefined &&
                        Number.isFinite(Number(pace));
                    if (els.levelBreakPaceStat) {
                        els.levelBreakPaceStat.hidden = !hasPace;
                    }
                    els.levelBreakPace.textContent = hasPace
                        ? tpl(t.breakSeconds, {
                              s: Number(pace).toFixed(2),
                          })
                        : "";
                }
                if (els.levelBreakCarry) {
                    const carry = Number(state._lastCarry) || 0;
                    if (els.levelBreakCarryStat) {
                        els.levelBreakCarryStat.hidden = !(carry > 0);
                    }
                    els.levelBreakCarry.textContent =
                        carry > 0
                            ? `+${tpl(t.breakSeconds, {
                                  s: fmtSeconds1(carry),
                              })}`
                            : "";
                }
                if (els.nextLevelBtn) {
                    els.nextLevelBtn.textContent = t.nextBtn;
                    els.nextLevelBtn.setAttribute(
                        "aria-label",
                        tpl(t.breakNextAria, { level: level + 1 }),
                    );
                }
                if (els.endSessionBtn) {
                    els.endSessionBtn.textContent = t.endBtn;
                    els.endSessionBtn.setAttribute("aria-label", t.breakEndAria);
                }
            }

            function openLevelBreak() {
                state.awaitingNext = true;
                if (typeof window.insights === "function")
                    window.insights(
                        "calm:break",
                        `${state.difficulty}:${insightField(state.sessionRound, 99)}:${formatCode()}`,
                    );
                renderLevelBreak();
                els.statsBar.hidden = true;
                els.statsToggleBtn?.setAttribute("aria-expanded", "false");
                if (els.boardWrapper) els.boardWrapper.inert = true;
                if (els.gameActions) els.gameActions.inert = true;
                if (els.pauseBtn) els.pauseBtn.disabled = true;
                if (els.restartBtn) els.restartBtn.disabled = true;
                if (els.backBtn) els.backBtn.disabled = true;
                if (els.statsToggleBtn) els.statsToggleBtn.disabled = true;
                if (els.levelBreak) {
                    els.levelBreak.hidden = false;
                    els.levelBreak.classList.add("active");
                }
                // Focus after the tap event finishes so the inert board cannot
                // steal it back.
                setTimeout(() => {
                    if (state.awaitingNext) {
                        els.nextLevelBtn?.focus({ preventScroll: true });
                    }
                }, 0);
            }

            function nextLevel() {
                if (!state.awaitingNext) return;
                playSfx("round.next");
                closeLevelBreak();
                state.sessionRound += 1;
                beginRound();
            }

            function endSessionFromBreak() {
                if (!state.awaitingNext) return;
                closeLevelBreak();
                finishSession("ended");
            }

            function beginRound() {
                closeLevelBreak();
                if (typeof clearReshuffleFeedback === "function") {
                    clearReshuffleFeedback();
                }
                clearTimer();
                clearAdvance();
                state.running = true;
                state.ended = false;
                state.paused = false;
                state.roundWrong = 0;
                state._lastWarnSecond = 0;
                state._roundCleared = false;
                state._roundPausedMs = 0;
                state._lastLevelPace = null;
                els.boardWrapper?.classList.remove("round-clear");
                state._roundTiming = { lastAt: null, fast: 0, mid: 0, slow: 0 };
                els.statsBar.hidden = true;
                els.statsToggleBtn?.setAttribute("aria-expanded", "false");
                els.pauseOverlay.hidden = true;
                els.pauseOverlay.classList.remove("active");
                els.pauseBtn.setAttribute("aria-pressed", "false");
                showScreen("game");
                buildItems();
                const config =
                    state.levelConfig ||
                    levelConfig(state.sessionRound, state.grid, state.difficulty);
                const started = performance.now();
                if (isTimedFormat()) {
                    // One fixed session clock: it starts once and keeps
                    // running across levels, only the boards change.
                    if (state.sessionRound === 1) {
                        state.roundDuration = state.duration;
                        state.timeLeft = state.duration;
                    }
                    state._roundBonus = 0;
                    state.bonusSeconds = 0;
                    state._lastCarry = 0;
                } else if (isNonstopFormat()) {
                    // One continuous clock: start with level 1's budget, then
                    // add each next level's full budget to what is left.
                    const budget = roundBudget(config, state.targetCount, 0);
                    if (state.sessionRound === 1) {
                        state.roundDuration = budget;
                        state.timeLeft = budget;
                        state._roundBonus = 0;
                    } else {
                        state.roundDuration += budget;
                        state._roundBonus = budget;
                        state._timeSaved =
                            (state._timeSaved || 0) + budget;
                    }
                    state.bonusSeconds = 0;
                    state._lastCarry = state._roundBonus;
                } else {
                    const carriedBonus = Math.max(0, state.bonusSeconds || 0);
                    state.roundDuration = roundBudget(
                        config,
                        state.targetCount,
                        carriedBonus,
                    );
                    state._roundBonus = Math.min(carriedBonus, config.bonusCap);
                    state.bonusSeconds = 0;
                    state.timeLeft = state.roundDuration;
                }
                if (!isContinuousFormat() || state.sessionRound === 1) {
                    state.startedAt = started;
                }
                // Round-start clock for the round_done/round_stat timing
                // fields. Kept separate from startedAt, which wrong taps and
                // pause shift.
                state._roundStartedAt = started;
                if (
                    typeof window.insights === "function" &&
                    state.targetBias !== 0
                ) {
                    window.insights(
                        "calm:adapt",
                        `${difficultyCode(state.difficulty)}:${insightField(state.sessionRound, 99)}:${state.targetBias > 0 ? "up" : "down"}:${insightField(state.flowStreak, 99)}:${formatCode()}`,
                    );
                }
                renderTarget();
                renderBoard();
                updateFlowBadge();
                updateGameNote();
                tick();
            }

            function clearTimer() {
                if (state.timerId) {
                    cancelAnimationFrame(state.timerId);
                    state.timerId = null;
                }
            }

            function clearAdvance() {
                if (state.advanceId) {
                    clearTimeout(state.advanceId);
                    state.advanceId = null;
                }
            }

            function tick() {
                if (!state.running || state.ended || state.paused) return;

                const elapsed = (performance.now() - state.startedAt) / 1000;
                state.timeLeft = Math.max(0, state.roundDuration - elapsed);

                const targetP = Math.max(0, state.timeLeft / state.roundDuration);
                const now = performance.now();
                if (Math.abs(targetP - state._lastP) > 0.015 || now - state._lastHudUpdate > 250) {
                    state._lastP = targetP;
                    state._lastHudUpdate = now;
                    const shown = Math.ceil(state.timeLeft);
                    els.timeText.textContent = shown;
                    if (
                        shown >= 1 &&
                        shown <= 5 &&
                        shown !== state._lastWarnSecond
                    ) {
                        state._lastWarnSecond = shown;
                        playSfx("timer.warn");
                    }
                    if (els.ring) {
                        els.ring.dataset.digits = String(String(shown).length);
                        els.ring.classList.toggle("is-low", state.timeLeft <= 9);
                        els.ring.setAttribute(
                            "aria-label",
                            timerSecondsLabel(shown),
                        );
                    }
                    els.ringProgress.style.strokeDasharray = CIRC;
                    els.ringProgress.style.strokeDashoffset = CIRC * (1 - targetP);
                }

                if (state.timeLeft <= 0) {
                    finishSession();
                    return;
                }

                state.timerId = requestAnimationFrame(tick);
            }

            function completeRound() {
                if (!state.running || state.ended) return;
                state.running = false;
                clearTimer();
                clearAdvance();

                const config =
                    state.levelConfig ||
                    levelConfig(state.sessionRound, state.grid, state.difficulty);
                const now = performance.now();
                const elapsedMs = Math.max(0, now - (state._roundStartedAt || now));
                // Insights keep their original whole-second round timing.
                const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
                const leftSec = Math.max(0, Math.floor(state.timeLeft));
                const roundWrong = state.roundWrong;
                // Net active play time for pace: wall time in the round minus
                // paused time (wrong-tap clock penalties are not play time).
                const activeMs = Math.max(
                    0,
                    elapsedMs - (state._roundPausedMs || 0),
                );
                state._playMs = (state._playMs || 0) + activeMs;
                const levelPace =
                    state.targetCount > 0 ? activeMs / 1000 / state.targetCount : null;
                state._lastLevelPace = levelPace;
                if (levelPace !== null) {
                    state._bestLevelPace =
                        state._bestLevelPace === null ||
                        state._bestLevelPace === undefined
                            ? levelPace
                            : Math.min(state._bestLevelPace, levelPace);
                }
                if (isContinuousFormat()) {
                    // Continuous formats never bank a capped carry: Non-stop
                    // adds the next level's budget in beginRound, Timed keeps
                    // its one fixed clock.
                    state.bonusSeconds = 0;
                    state._lastCarry = 0;
                } else {
                    // Time saved carries in tenths of a second, capped by
                    // both this level's and the next level's bonus cap, so
                    // the value shown on the break card is exactly what the
                    // next level receives.
                    const nextConfig = levelConfig(
                        state.sessionRound + 1,
                        state.grid,
                        state.difficulty,
                    );
                    const leftTenths = Math.max(
                        0,
                        Math.floor(state.timeLeft * 10) / 10,
                    );
                    state.bonusSeconds = Math.min(
                        leftTenths,
                        Math.max(0, config.bonusCap || 0),
                        Math.max(0, nextConfig.bonusCap || 0),
                    );
                    state._lastCarry = state.bonusSeconds;
                    state._timeSaved =
                        (state._timeSaved || 0) + state.bonusSeconds;
                }
                state.roundsCleared += 1;
                if (!isContinuousFormat()) {
                    state.score += Math.round(state.timeLeft * 2);
                }
                if (roundWrong === 0) state.flowStreak += 1;
                else state.flowStreak = 0;
                state.lastRoundWrong = roundWrong;
                state.bestFlowStreak = Math.max(
                    state.bestFlowStreak,
                    state.flowStreak,
                );
                state._roundCleared = true;
                els.boardWrapper?.classList.add("round-clear");
                updateHUD();
                updateFlowBadge();
                updateGameNote();
                playSfx("round.clear");
                if (state.flowStreak >= 3) {
                    playSfx("flow.ping", { delay: 0.32 });
                }
                if (typeof window.insights === "function") {
                    const timing = state._roundTiming || {
                        fast: 0,
                        mid: 0,
                        slow: 0,
                    };
                    const cols = getBoardDimensions().cols;
                    window.insights(
                        "calm:round_done",
                        `${state.difficulty}:${insightField(state.sessionRound, 99)}:${insightField(state.hits, 999)}:${insightField(state.wrong, 99)}:${insightField(seconds, 99)}:${insightField(timing.fast, 99)}:${insightField(timing.mid, 99)}:${insightField(timing.slow, 99)}:${formatCode()}`,
                    );
                    window.insights(
                        "calm:round_stat",
                        `${difficultyCode(state.difficulty)}:${modeCode()}:${insightField(state.sessionRound, 99)}:${insightField(cols, 9)}:${insightField(state.targetCount, 99)}:${insightField(roundWrong, 9)}:${insightField(Math.round(state.roundDuration), 999)}:${insightField(seconds, 99)}:${insightField(leftSec, 99)}:${insightField(state.flowStreak, 99)}:${formatCode()}:${formatDurationField()}`,
                    );
                    window.insights(
                        "calm:level_complete",
                        `${state.difficulty}:${insightField(state.sessionRound, 99)}:${formatCode()}`,
                    );
                }

                if (isContinuousFormat()) {
                    // Instant hand-off: the next board replaces this one in
                    // the same frame, with no break card in between.
                    state.sessionRound += 1;
                    beginRound();
                } else {
                    // A natural break: no auto-advance. The player decides
                    // when the next level starts (or ends the session).
                    openLevelBreak();
                }
            }

            function finishSession(reason) {
                const endedByUser = reason === "ended";
                state.running = false;
                state.ended = true;
                state.paused = false;
                state.bonusSeconds = 0;
                clearTimer();
                clearAdvance();
                closeLevelBreak();
                if (typeof clearReshuffleFeedback === "function") {
                    clearReshuffleFeedback();
                }
                els.pauseOverlay.hidden = true;
                els.pauseOverlay.classList.remove("active");
                state._roundCleared = false;
                els.boardWrapper?.classList.remove("round-clear");

                const remaining = state.targetsRemaining;
                const outcome = endedByUser
                    ? "ended"
                    : remaining === 0
                      ? "cleared"
                      : "timeout";
                if (typeof window.insights === "function") {
                    window.insights(
                        "calm:session_end",
                        `${state.difficulty}:${outcome}:${state.sessionRound}:${formatCode()}:${formatDurationField()}`,
                    );
                    if (outcome === "timeout") {
                        const cols = getBoardDimensions().cols;
                        const elapsedSec = Math.max(
                            0,
                            Math.floor(
                                (performance.now() -
                                    (state._roundStartedAt ||
                                        performance.now())) /
                                    1000,
                            ),
                        );
                        window.insights(
                            "calm:level_failed",
                            `${state.difficulty}:${insightField(state.sessionRound, 99)}:${formatCode()}`,
                        );
                        window.insights(
                            "calm:round_fail",
                            `${difficultyCode(state.difficulty)}:${modeCode()}:${insightField(state.sessionRound, 99)}:${insightField(cols, 9)}:${insightField(state.targetCount, 99)}:${insightField(remaining, 99)}:${insightField(Math.round(state.roundDuration), 999)}:${insightField(elapsedSec, 99)}:${insightField(state.roundWrong, 9)}:${formatCode()}`,
                        );
                    }
                }
                // Close out the live round's active play time.
                if (!endedByUser) {
                    const nowMs = performance.now();
                    const activeMs = Math.max(
                        0,
                        nowMs -
                            (state._roundStartedAt || nowMs) -
                            (state._roundPausedMs || 0),
                    );
                    state._playMs = (state._playMs || 0) + activeMs;
                }
                reportGameEnd(endedByUser ? "ended" : "timeout");
                const accuracy =
                    state.hits + state.wrong === 0
                        ? 0
                        : state.hits / (state.hits + state.wrong);
                const playSeconds = Math.max(0, (state._playMs || 0) / 1000);
                const elapsedSeconds = Math.round(playSeconds);
                const avgPaceSeconds =
                    state.hits > 0 && playSeconds > 0
                        ? Number((playSeconds / state.hits).toFixed(3))
                        : null;
                const session = {
                    score: state.score,
                    hits: state.hits,
                    wrong: state.wrong,
                    accuracy,
                    remaining,
                    roundsCleared: state.roundsCleared,
                    roundReached: state.sessionRound,
                    bestFlowStreak: state.bestFlowStreak,
                    mode: state.mode,
                    sound: state.soundOn === true,
                    format: gameFormat(),
                    duration: isTimedFormat() ? state.duration : null,
                    difficulty: state.difficulty,
                    outcome,
                    grid: state.grid,
                    gridCols: getBoardDimensions().cols,
                    elapsedSeconds,
                    timeLostSeconds: state.wrong,
                    timeSavedSeconds: Number(
                        (state._timeSaved || 0).toFixed(1),
                    ),
                    avgPaceSeconds,
                    bestLevelPaceSeconds:
                        state._bestLevelPace !== null &&
                        state._bestLevelPace !== undefined
                            ? Number(state._bestLevelPace.toFixed(3))
                            : null,
                    maxRoundWrong: state._maxRoundWrong || 0,
                    sessionStartedAt: new Date(
                        state.sessionStartedAt || Date.now(),
                    ).toISOString(),
                };
                session.records = computeRecordFlags(session, loadStats());
                if (isContinuousFormat()) {
                    session.best = saveModeBest(session);
                }
                state.lastSession = session;

                saveStats(session);
                renderResults(session);
                playSfx("session.end");
                showScreen("results");
            }

            function recordTagHtml(text, tone) {
                if (!text) return "";
                return `<div class="record-tag record-tag--${tone}">${text}</div>`;
            }

            function renderResults(session) {
                const t = getLang();
                const cleared = hasNumber(session.roundsCleared)
                    ? Math.max(0, Number(session.roundsCleared))
                    : 0;
                const hits = hasNumber(session.hits)
                    ? Math.max(0, Number(session.hits))
                    : null;
                const wrong = hasNumber(session.wrong)
                    ? Math.max(0, Number(session.wrong))
                    : null;
                const records = session.records || {};

                if (els.resultCard) {
                    const unit =
                        cleared === 1 ? t.levelClearedUnit : t.levelsClearedUnit;
                    const reached = reachedLevelText(session);
                    const continuous =
                        session.format === "timed" ||
                        session.format === "nonstop";
                    // The resolved setup this session actually ran: grid is
                    // already in the reached line, so this adds difficulty,
                    // format and mode. Best-score keys use the same values.
                    const setupLine = [
                        sessionDifficultyLabel(session, t),
                        sessionFormatLabel(session, t),
                        sessionModeLabel(session, t),
                    ]
                        .filter(Boolean)
                        .join(" · ");
                    const bestLine = hasNumber(session.best)
                        ? `${t.bestLevels} ${fmtNumber(session.best)}`
                        : "";
                    const brand = continuous
                        ? `${t.title} · ${formatLabelFor(session.format)}`
                        : t.title;
                    const flow =
                        Number(session.bestFlowStreak) > 0
                            ? `<p class="result-card-flow">${t.bestFlow} ×${Math.min(
                                  Number(session.bestFlowStreak),
                                  9,
                              )}</p>`
                            : "";
                    els.resultCard.innerHTML = `
        <p class="result-card-brand">${brand}</p>
        <p class="result-card-score">${fmtNumber(cleared)}</p>
        <p class="result-card-unit">${unit}</p>
        ${reached ? `<p class="result-card-meta"><span class="result-meta-line">${reached}</span></p>` : ""}
        ${setupLine ? `<p class="result-card-meta"><span class="result-meta-line">${setupLine}</span></p>` : ""}
        ${bestLine ? `<p class="result-card-meta"><span class="result-meta-line">${bestLine}</span></p>` : ""}
        ${recordTagHtml(records.levels ? t.recordMostLevels : "", "good")}
        ${flow}
      `;
                }

                const tapsTotal =
                    hits !== null && wrong !== null ? hits + wrong : null;

                // Accuracy
                let accValue = "—";
                let accSub = "";
                if (tapsTotal === 0) {
                    accSub = t.noTapsThisSession;
                } else if (hasNumber(session.accuracy)) {
                    accValue = fmtPct2(session.accuracy);
                    if (tapsTotal !== null) {
                        accSub = tpl(t.tapsMatchedSub, {
                            hits: fmtNumber(hits),
                            total: fmtNumber(tapsTotal),
                        });
                    }
                }
                const accBadge = records.accuracy
                    ? recordTagHtml(t.recordBestAccuracy, "good")
                    : records.worstAccuracy
                      ? recordTagHtml(t.recordLowestAccuracy, "bad")
                      : "";

                // Avg pace
                const paceValue = hasNumber(session.avgPaceSeconds)
                    ? fmtPace(session.avgPaceSeconds)
                    : "—";
                const paceSub = hasNumber(session.avgPaceSeconds)
                    ? t.avgPaceSub
                    : "";
                const paceBadge = records.pace
                    ? recordTagHtml(t.recordBestPace, "good")
                    : records.worstPace
                      ? recordTagHtml(t.recordWorstPace, "bad")
                      : "";

                // Time lost to wrong taps
                const lostValue = wrong !== null ? `${fmtNumber(wrong)}s` : "—";
                const lostSub =
                    wrong === null
                        ? ""
                        : wrong > 0
                          ? tpl(t.timeLostSub, { n: wrong, n_s: wrong })
                          : t.noWrongTaps;
                const lostBadge = records.timeLost
                    ? recordTagHtml(t.recordFewestLost, "good")
                    : records.worstTimeLost
                      ? recordTagHtml(t.recordMostLost, "bad")
                      : "";

                // Time played
                const playedValue = hasNumber(session.elapsedSeconds)
                    ? fmtDuration(Number(session.elapsedSeconds))
                    : "—";
                const playedBadge = records.longest
                    ? recordTagHtml(t.recordLongest, "good")
                    : "";

                const cards = [
                    [t.accuracyLabel, accValue, accSub, accBadge],
                    [t.avgPace, paceValue, paceSub, paceBadge],
                    [t.timeLost, lostValue, lostSub, lostBadge],
                    [t.totalTimePlayed, playedValue, "", playedBadge],
                ];

                els.resultsGrid.innerHTML = cards
                    .map(
                        ([label, value, sub, badge]) => `
        <div class="stat">
          <div class="stat-label">${label}</div>
          <div class="stat-value">${value}</div>
          ${sub ? `<div class="stat-sub">${sub}</div>` : ""}
          ${badge}
        </div>
      `,
                    )
                    .join("");
            }

            function resultSummaryText(session) {
                const t = getLang();
                const cleared = Number(session.roundsCleared) || 0;
                const fmtPrefix =
                    session.format === "timed" || session.format === "nonstop"
                        ? `${formatLabelFor(session.format)}${session.format === "timed" ? ` ${durationLabel(session.duration)}` : ""} — `
                        : "";
                const parts = [
                    `${t.title} — ${fmtPrefix}${tpl(t.levelsCountShort, { n: cleared, n_s: cleared })}`,
                ];
                const reached = reachedLevelText(session);
                if (reached) parts.push(reached);
                const taps =
                    (Number(session.hits) || 0) + (Number(session.wrong) || 0);
                if (taps > 0 && hasNumber(session.accuracy)) {
                    parts.push(
                        `${t.accuracyLabel} ${fmtPct2(session.accuracy)}`,
                    );
                }
                if (hasNumber(session.avgPaceSeconds)) {
                    parts.push(
                        tpl(t.rowPace, { s: fmtPace(session.avgPaceSeconds) }),
                    );
                }
                const wrong = Number(session.wrong) || 0;
                if (wrong > 0) {
                    parts.push(
                        tpl(t.rowLost, {
                            s: fmtNumber(wrong),
                            n: wrong,
                            n_s: wrong,
                        }),
                    );
                }
                if (hasNumber(session.elapsedSeconds)) {
                    parts.push(
                        tpl(t.timePlayed, {
                            time: fmtDuration(Number(session.elapsedSeconds)),
                        }),
                    );
                }
                if (Number(session.bestFlowStreak) > 0) {
                    parts.push(
                        `${t.bestFlow} ×${Math.min(Number(session.bestFlowStreak), 9)}`,
                    );
                }
                if (hasNumber(session.best)) {
                    parts.push(
                        `${t.bestLevels} ${fmtNumber(session.best)}`,
                    );
                }
                return parts.join(" · ");
            }

            function showScreen(screen) {
                if (screen !== "game") closeLevelBreak();
                const screens = [
                    els.intro,
                    els.home,
                    els.gameWrap,
                    els.results,
                    els.stats,
                ];
                for (const el of screens) {
                    if (!el) continue;
                    el.classList.remove("active");
                    el.hidden = true;
                }

                const next =
                    screen === "intro"
                        ? els.intro
                        : screen === "home"
                          ? els.home
                          : screen === "game"
                            ? els.gameWrap
                            : screen === "results"
                              ? els.results
                              : els.stats;
                next.hidden = false;
                next.classList.add("active");
                if (screen !== "game") {
                    els.boardWrapper?.classList.remove("round-clear");
                    els.statsBar.hidden = true;
                    els.statsToggleBtn?.setAttribute("aria-expanded", "false");
                }
                const shell = document.querySelector(".shell");
                document.body.classList.toggle(
                    "home-active",
                    screen === "home" || screen === "intro",
                );
                document.body.classList.toggle("in-game", screen === "game");
                shell?.classList.toggle("in-game", screen === "game");
                shell?.classList.toggle(
                    "sub-screen",
                    screen === "results" || screen === "stats",
                );
            }
