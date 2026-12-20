            function toggleStatsBar() {
                els.statsBar.hidden = !els.statsBar.hidden;
                els.statsToggleBtn.setAttribute(
                    "aria-expanded",
                    String(!els.statsBar.hidden),
                );
            }

            function setPaused(paused) {
                if (!state.running || state.ended) return;
                if (paused && !state.paused) {
                    state._pausedAt = performance.now();
                } else if (!paused && state.paused && state._pausedAt) {
                    const pausedFor = Math.max(
                        0,
                        performance.now() - state._pausedAt,
                    );
                    state._pausedMs = (state._pausedMs || 0) + pausedFor;
                    state._roundPausedMs =
                        (state._roundPausedMs || 0) + pausedFor;
                    state._pausedAt = 0;
                }
                state.paused = paused;
                const t = getLang();
                els.pauseBtn.setAttribute("aria-pressed", String(paused));
                els.pauseBtn.setAttribute(
                    "aria-label",
                    paused ? t.resume : t.pause,
                );
                const pauseLabel = els.pauseBtn.querySelector(".action-label");
                if (pauseLabel) {
                    pauseLabel.textContent = paused ? t.resume : t.pause;
                }
                if (paused) {
                    if (typeof window.insights === "function")
                        window.insights(
                            "calm:quit",
                            `pause:${state.sessionRound}:${formatCode()}`,
                        );
                    playSfx("pause");
                    clearTimer();
                    els.pauseOverlay.hidden = false;
                    els.pauseOverlay.classList.add("active");
                    els.resumeBtn?.focus();
                } else {
                    if (typeof window.insights === "function")
                        window.insights(
                            "calm:resume",
                            `${state.difficulty}:${state.sessionRound}:${formatCode()}`,
                        );
                    playSfx("resume");
                    const focusWasInside = els.pauseOverlay.contains(
                        document.activeElement,
                    );
                    els.pauseOverlay.hidden = true;
                    els.pauseOverlay.classList.remove("active");
                    if (
                        focusWasInside ||
                        document.activeElement === document.body ||
                        !document.activeElement
                    ) {
                        els.pauseBtn?.focus();
                    }
                    state.startedAt =
                        performance.now() -
                        (state.roundDuration - state.timeLeft) * 1000;
                    tick();
                }
            }

            function shuffle(arr) {
                for (let i = arr.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [arr[i], arr[j]] = [arr[j], arr[i]];
                }
                return arr;
            }

            function randomInt(min, max) {
                return Math.floor(Math.random() * (max - min + 1)) + min;
            }

            function cryptoRandomId() {
                if (window.crypto?.randomUUID)
                    return window.crypto.randomUUID();
                return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
            }
