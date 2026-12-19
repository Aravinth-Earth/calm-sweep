            function beginRound() {
                clearTimer();
                clearAdvance();
                state.running = true;
                state.ended = false;
                state.paused = false;
                state.roundWrong = 0;
                state._roundCleared = false;
                els.boardWrapper?.classList.remove("round-clear");
                state._roundTiming = { lastAt: null, fast: 0, mid: 0, slow: 0 };
                els.statsBar.hidden = true;
                els.statsToggleBtn?.setAttribute("aria-expanded", "false");
                els.pauseOverlay.hidden = true;
                els.pauseOverlay.classList.remove("active");
                els.pauseBtn.setAttribute("aria-pressed", "false");
                showScreen("game");
                buildItems();
                const carriedBonus = Math.max(0, state.bonusSeconds || 0);
                const config =
                    state.levelConfig ||
                    levelConfig(state.sessionRound, state.grid, state.difficulty);
                state.roundDuration = roundBudget(
                    config,
                    state.targetCount,
                    carriedBonus,
                );
                state._roundBonus = Math.min(carriedBonus, config.bonusCap);
                state.bonusSeconds = 0;
                state.timeLeft = state.roundDuration;
                const started = performance.now();
                state.startedAt = started;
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
                        `${difficultyCode(state.difficulty)}:${insightField(state.sessionRound, 99)}:${state.targetBias > 0 ? "up" : "down"}:${insightField(state.flowStreak, 99)}`,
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
                const seconds = Math.max(
                    0,
                    Math.floor((now - (state._roundStartedAt || now)) / 1000),
                );
                const leftSec = Math.max(0, Math.floor(state.timeLeft));
                const roundWrong = state.roundWrong;
                state.bonusSeconds = Math.min(
                    leftSec,
                    Math.max(0, config.bonusCap || 0),
                );
                state.roundsCleared += 1;
                state.score += Math.round(state.timeLeft * 2);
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
                haptic(10);
                playTone(960, 0.07, "sine");
                if (typeof window.insights === "function") {
                    const timing = state._roundTiming || {
                        fast: 0,
                        mid: 0,
                        slow: 0,
                    };
                    const cols = getBoardDimensions(state.sessionRound).cols;
                    window.insights(
                        "calm:round_done",
                        `${state.difficulty}:${insightField(state.sessionRound, 99)}:${insightField(state.hits, 999)}:${insightField(state.wrong, 99)}:${insightField(seconds, 99)}:${insightField(timing.fast, 99)}:${insightField(timing.mid, 99)}:${insightField(timing.slow, 99)}`,
                    );
                    window.insights(
                        "calm:round_stat",
                        `${difficultyCode(state.difficulty)}:${modeCode()}:${insightField(state.sessionRound, 99)}:${insightField(cols, 9)}:${insightField(state.targetCount, 99)}:${insightField(roundWrong, 9)}:${insightField(Math.round(state.roundDuration), 999)}:${insightField(seconds, 99)}:${insightField(leftSec, 99)}:${insightField(state.flowStreak, 99)}`,
                    );
                    window.insights(
                        "calm:level_complete",
                        `${state.difficulty}:${insightField(state.sessionRound, 99)}`,
                    );
                }

                state.advanceId = setTimeout(() => {
                    state.sessionRound += 1;
                    beginRound();
                }, 850);
            }

            function finishSession() {
                state.running = false;
                state.ended = true;
                state.paused = false;
                state.bonusSeconds = 0;
                clearTimer();
                clearAdvance();
                els.pauseOverlay.hidden = true;
                els.pauseOverlay.classList.remove("active");
                state._roundCleared = false;
                els.boardWrapper?.classList.remove("round-clear");

                const remaining = state.targetsRemaining;
                // Same condition the results screen uses to say "cleared" vs
                // "time expired", so the counter and the UI never disagree.
                const outcome = remaining === 0 ? "cleared" : "timeout";
                if (typeof window.insights === "function") {
                    window.insights(
                        "calm:session_end",
                        `${state.difficulty}:${outcome}:${state.sessionRound}`,
                    );
                    if (outcome === "timeout") {
                        const cols = getBoardDimensions(state.sessionRound).cols;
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
                            `${state.difficulty}:${insightField(state.sessionRound, 99)}`,
                        );
                        window.insights(
                            "calm:round_fail",
                            `${difficultyCode(state.difficulty)}:${modeCode()}:${insightField(state.sessionRound, 99)}:${insightField(cols, 9)}:${insightField(state.targetCount, 99)}:${insightField(remaining, 99)}:${insightField(Math.round(state.roundDuration), 999)}:${insightField(elapsedSec, 99)}:${insightField(state.roundWrong, 9)}`,
                        );
                    }
                }
                reportGameEnd("timeout");
                const accuracy =
                    state.hits + state.wrong === 0
                        ? 0
                        : state.hits / (state.hits + state.wrong);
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
                };
                state.lastSession = session;

                saveStats(session);
                renderResults(session);
                showScreen("results");
            }

            function renderResults(session) {
                const compact =
                    window.innerWidth <= 390 || window.innerHeight <= 700;
                const t = getLang();
                const cards = compact
                    ? [
                          [t.finalScore ?? "Final score", session.score],
                          [t.accuracy ?? "Accuracy", `${Math.round(session.accuracy * 100)}%`],
                          [
                              t.finish ?? "Finish",
                              session.remaining === 0
                                  ? t.completed
                                  : t.timeExpired,
                          ],
                      ]
                    : [
                          [t.finalScore ?? "Final score", session.score],
                          [t.accuracy ?? "Accuracy", `${Math.round(session.accuracy * 100)}%`],
                          [t.roundsCleared ?? "Rounds cleared", session.roundsCleared],
                          [t.roundReached ?? "Round reached", session.roundReached],
                          [t.correctTaps ?? "Correct taps", session.hits],
                          [t.wrongTaps ?? "Wrong taps", session.wrong],
                          [t.targetsLeft ?? "Targets left", session.remaining],
                          [
                              t.finish ?? "Finish",
                              session.remaining === 0
                                  ? t.roundCompletedCleanly ?? "Round completed cleanly"
                                  : t.timeExpired,
                          ],
                      ];

                els.resultsGrid.innerHTML = cards
                    .map(
                        ([label, value]) => `
        <div class="stat">
          <div class="stat-label">${label}</div>
          <div class="stat-value">${value}</div>
        </div>
      `,
                    )
                    .join("");

                if (els.resultCard) {
                    const acc = Math.round(session.accuracy * 100);
                    const flow =
                        session.bestFlowStreak > 0
                            ? `<p class="result-card-flow">${t.bestFlow} ×${Math.min(session.bestFlowStreak, 9)}</p>`
                            : "";
                    els.resultCard.innerHTML = `
        <p class="result-card-brand">${t.title}</p>
        <p class="result-card-score">${session.score}</p>
        <p class="result-card-meta">${t.roundReached} ${session.roundReached} · ${t.roundsCleared} ${session.roundsCleared} · ${t.accuracy} ${acc}%</p>
        ${flow}
      `;
                }

                if (compact) {
                    const summary = els.results.querySelector(".subtle");
                    if (summary) {
                        summary.textContent = t.summaryBody;
                    }
                }
            }

            function resultSummaryText(session) {
                const t = getLang();
                const acc = Math.round((session.accuracy || 0) * 100);
                return `${t.title} — ${t.finalScore}: ${session.score} · ${t.roundReached}: ${session.roundReached} · ${t.roundsCleared}: ${session.roundsCleared} · ${t.accuracy}: ${acc}%`;
            }

            function showScreen(screen) {
                const screens = [els.home, els.gameWrap, els.results, els.stats];
                for (const el of screens) {
                    el.classList.remove("active");
                    el.hidden = true;
                }

                const next =
                    screen === "home"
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
                shell?.classList.toggle("in-game", screen === "game");
                shell?.classList.toggle(
                    "sub-screen",
                    screen === "results" || screen === "stats",
                );
            }
