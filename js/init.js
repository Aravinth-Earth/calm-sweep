            // Taps act on pointerdown: no release delay, and every finger is its
            // own pointer (a click is synthesised for only one touch at a time,
            // and a pan gesture cancels it). Keyboard activation still arrives
            // as a click with detail 0 and no preceding pointerdown.
            const pointerEventsSupported = "PointerEvent" in window;
            if (pointerEventsSupported) {
                els.board.addEventListener("pointerdown", (e) => {
                    if (e.pointerType === "mouse" && e.button !== 0) return;
                    const tile =
                        e.target.closest && e.target.closest(".tile");
                    onBoardPress(tile || null);
                });
            }
            els.board.addEventListener("click", (e) => {
                // A pointer tap already acted on pointerdown; only keyboard
                // activation (detail 0) reaches the board as a click alone.
                if (pointerEventsSupported && e.detail !== 0) return;
                const tile = e.target.closest && e.target.closest(".tile");
                onBoardPress(tile || null);
            });
            els.startBtn.addEventListener("click", startSession);
            els.viewStatsBtn.addEventListener("click", () => {
                playSfx("ui.tap");
                showScreen("stats");
            });
            els.statsToggleBtn?.addEventListener("click", () => {
                playSfx("ui.tap");
                toggleStatsBar();
            });
            els.pauseBtn.addEventListener("click", () => setPaused(!state.paused));
            els.nextLevelBtn?.addEventListener("click", nextLevel);
            els.endSessionBtn?.addEventListener("click", endSessionFromBreak);
            els.resumeBtn.addEventListener("click", () => setPaused(false));
            els.restartBtn?.addEventListener("click", () => {
                if (typeof window.insights === "function")
                    window.insights(
                        "calm:quit",
                        `restart:${state.sessionRound}:${formatCode()}`,
                    );
                reportGameEnd("restart");
                startSession();
            });
            els.playAgainBtn.addEventListener("click", () => {
                if (typeof window.insights === "function")
                    window.insights(
                        "calm:play_again",
                        `${state.difficulty}:${state.sessionRound}:${formatCode()}:${formatDurationField()}`,
                    );
                startSession();
            });
            els.backBtn?.addEventListener("click", () => {
                if (!state.ended && typeof window.insights === "function")
                    window.insights(
                        "calm:quit",
                        `home:${state.sessionRound}:${formatCode()}`,
                    );
                if (!state.ended) reportGameEnd("home");
                clearTimer();
                clearAdvance();
                state.running = false;
                state.ended = true;
                state.paused = false;
                state.bonusSeconds = 0;
                els.statsBar.hidden = true;
                els.pauseOverlay.hidden = true;
                if (typeof closeLevelBreak === "function") closeLevelBreak();
                playSfx("ui.tap");
                showScreen("home");
            });
            els.homeBtn.addEventListener("click", () => {
                if (!state.ended && typeof window.insights === "function")
                    window.insights(
                        "calm:quit",
                        `home:${state.sessionRound}:${formatCode()}`,
                    );
                if (!state.ended) reportGameEnd("home");
                clearTimer();
                clearAdvance();
                state.running = false;
                state.ended = true;
                state.paused = false;
                state.bonusSeconds = 0;
                els.statsBar.hidden = true;
                els.pauseOverlay.hidden = true;
                if (typeof closeLevelBreak === "function") closeLevelBreak();
                playSfx("ui.tap");
                showScreen("home");
            });
            els.soundBtn.addEventListener("click", toggleSound);
            els.resetStatsBtn.addEventListener("click", () => {
                playSfx("ui.tap");
                resetStats();
            });
            els.copyResultBtn?.addEventListener("click", async () => {
                if (!state.lastSession) return;
                playSfx("ui.tap");
                const t = getLang();
                let ok = true;
                try {
                    if (navigator.clipboard?.writeText) {
                        await navigator.clipboard.writeText(
                            resultSummaryText(state.lastSession),
                        );
                    } else {
                        ok = false;
                    }
                } catch (_) {
                    ok = false;
                }
                if (els.copyResultBtnLabel) {
                    els.copyResultBtnLabel.textContent = ok
                        ? t.copied
                        : t.copyFailed;
                }
                clearTimeout(state._copyTimer);
                state._copyTimer = setTimeout(() => {
                    if (els.copyResultBtnLabel) {
                        els.copyResultBtnLabel.textContent =
                            getLang().copyResult;
                    }
                }, 1600);
            });
            els.statsBackBtn.addEventListener("click", () => {
                playSfx("ui.tap");
                showScreen("home");
            });
            els.gridButtons
                ?.querySelectorAll("[data-grid]")
                .forEach((button) => {
                    button.addEventListener("click", () => {
                        state.grid = validGrid(button.dataset.grid);
                        playSelect("grid", GRID_SIZES.indexOf(state.grid));
                        savePrefs();
                        syncGridButtons();
                        if (state.target && !state.running) {
                            state.target = chooseTarget();
                            renderTarget();
                        }
                    });
                });
            els.difficultyButtons
                ?.querySelectorAll("[data-difficulty]")
                .forEach((button) => {
                    button.addEventListener("click", () => {
                        state.difficulty = button.dataset.difficulty;
                        playSelect(
                            "difficulty",
                            DIFFICULTY_KEYS.indexOf(state.difficulty),
                        );
                        savePrefs();
                        syncDifficultyButtons();
                    });
                });
            els.languageButtons
                ?.querySelectorAll("[data-language]")
                .forEach((button) => {
                    button.addEventListener("click", () => {
                        playSfx("ui.tap");
                        setLanguage(button.dataset.language);
                        toggleLangMenu(false);
                        els.langBtn?.focus();
                    });
                });

            els.langBtn?.addEventListener("click", () => {
                playSfx("ui.tap");
                toggleLangMenu();
            });
            document.addEventListener("click", (event) => {
                if (!els.langMenu || els.langMenu.hidden) return;
                if (
                    els.langBtn?.contains(event.target) ||
                    els.langMenu.contains(event.target)
                )
                    return;
                toggleLangMenu(false);
            });

            els.pickButtons
                ?.querySelectorAll("[data-pick]")
                .forEach((button) => {
                    button.addEventListener("click", () => {
                        playSfx("ui.tap");
                        setPick(button.dataset.pick);
                    });
                });
            els.rerollBtn?.addEventListener("click", () => {
                if (!isRandomPick()) return;
                rollSetup();
                savePrefs();
                spinDie();
                playSfx("pick.reroll");
            });

            els.helpBtn?.addEventListener("click", () => {
                playSfx("ui.tap");
                openIntroDialog(els.helpBtn);
            });
            els.pauseHelpBtn?.addEventListener("click", () => {
                playSfx("ui.tap");
                openIntroDialog(els.pauseHelpBtn);
            });
            els.introStartBtn?.addEventListener("click", () => {
                playSfx("ui.tap");
                markIntroSeen();
                showScreen("home");
            });
            const closeIntroWithTap = () => {
                playSfx("ui.tap");
                closeIntroDialog();
            };
            els.introCloseBtn?.addEventListener("click", closeIntroWithTap);
            els.introGotItBtn?.addEventListener("click", closeIntroWithTap);
            els.introResetBtn?.addEventListener("click", () => {
                playSfx("ui.tap");
                clearIntroSeen();
                els.introResetBtn.disabled = true;
                els.introResetBtn.textContent = getLang().introResetDone;
            });
            els.introDialog?.addEventListener("click", (event) => {
                if (event.target === els.introDialog) closeIntroDialog();
            });
            document.addEventListener("keydown", (event) => {
                if (els.introDialog && !els.introDialog.hidden) {
                    if (event.key === "Escape") {
                        event.preventDefault();
                        closeIntroDialog();
                        return;
                    }
                    if (event.key === "Tab") {
                        trapIntroDialogFocus(event);
                        return;
                    }
                    return;
                }
                if (
                    event.key === "Escape" &&
                    els.langMenu &&
                    !els.langMenu.hidden
                ) {
                    toggleLangMenu(false);
                    els.langBtn?.focus();
                }
            });

            els.modeButtons
                ?.querySelectorAll("[data-mode]")
                .forEach((button) => {
                    button.addEventListener("click", () => {
                        playSfx("ui.tap");
                        state.mode = button.dataset.mode;
                        savePrefs();
                        syncModeButtons();
                        if (typeof updateModeLegend === "function") {
                            updateModeLegend();
                        }
                        if (state.target) renderTarget();
                    });
                });

            els.formatButtons
                ?.querySelectorAll("[data-format]")
                .forEach((button) => {
                    button.addEventListener("click", () => {
                        playSfx("ui.tap");
                        state.format = button.dataset.format;
                        savePrefs();
                        syncFormatButtons();
                    });
                });

            els.durationButtons
                ?.querySelectorAll("[data-duration]")
                .forEach((button) => {
                    button.addEventListener("click", () => {
                        playSfx("ui.tap");
                        const value = Number(button.dataset.duration);
                        state.duration = TIMED_DURATIONS.includes(value)
                            ? value
                            : 300;
                        savePrefs();
                        syncFormatButtons();
                    });
                });

            window.addEventListener("resize", () => {
                if (state.running) {
                    // Keep current round stable; do not rebuild board mid-play.
                    return;
                }
                if (state.target) {
                    renderTarget();
                    const { cols } = getBoardDimensions();
                    els.board.style.setProperty("--cols", cols);
                    els.board.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
                    els.board.style.gridTemplateRows = `repeat(${cols}, minmax(0, 1fr))`;
                }
            });

            // One close signal per session, only while a round is live and the
            // session has not already been reported by calm:session_end.
            function reportSessionClose(reason) {
                if (state._sessionCloseSent || state.ended || !state.running)
                    return;
                state._sessionCloseSent = true;
                if (typeof window.insights === "function")
                    window.insights(
                        "calm:session_close",
                        `${state.difficulty}:${reason}:${insightField(state.sessionRound, 99)}:${insightField(state.hits, 999)}:${insightField(state.wrong, 99)}:${formatCode()}`,
                    );
            }

            window.addEventListener("pagehide", () => {
                reportSessionClose("pagehide");
                reportGameEnd("pagehide");
            });
            // A bfcache restore revives a game whose terminal pagehide was
            // already reported. Close it cleanly instead of leaving a running
            // round without a game id.
            window.addEventListener("pageshow", (event) => {
                if (!event.persisted) return;
                if (!state.running && !state.gameId) return;
                clearTimer();
                clearAdvance();
                state.running = false;
                state.ended = true;
                state.paused = false;
                state.bonusSeconds = 0;
                state.gameId = null;
                try {
                    window.__insightsGameId = "";
                } catch (_) {}
                els.statsBar.hidden = true;
                els.pauseOverlay.hidden = true;
                if (typeof closeLevelBreak === "function") closeLevelBreak();
                showScreen("home");
            });
            document.addEventListener("visibilitychange", () => {
                if (document.hidden) {
                    reportSessionClose("hidden");
                    sfxSuspend();
                } else {
                    sfxUnlock();
                }
            });

            // Real gestures unlock Web Audio. iOS only honours resume() inside
            // pointerup / keydown, so the listeners stay armed for the life of
            // the page and double as re-arming after Safari interrupts audio.
            ["pointerdown", "pointerup", "keydown"].forEach((type) => {
                document.addEventListener(type, sfxUnlock, {
                    capture: true,
                    passive: true,
                });
            });

            const prefs = loadPrefs();
            state.difficulty = prefs.difficulty === "medium" || prefs.difficulty === "hard" || prefs.difficulty === "extraHard"
                ? prefs.difficulty
                : "easy";
            state.grid = validGrid(prefs.grid);
            state.mode = prefs.mode === "shape" ? "shape" : "color";
            state.format =
                prefs.format === "nonstop" || prefs.format === "timed"
                    ? prefs.format
                    : "classic";
            state.duration = TIMED_DURATIONS.includes(Number(prefs.duration))
                ? Number(prefs.duration)
                : 300;
            state.language =
                prefs.language === "ta" || prefs.language === "en"
                    ? prefs.language
                    : inferLanguage();
            state.pick = prefs.pick === "manual" ? "manual" : "random";
            state.soundOn = prefs.sound !== false;
            applyLanguage();
            syncSoundButton();
            syncGridButtons();
            syncDifficultyButtons();
            syncLanguageButtons();
            syncModeButtons();
            syncFormatButtons();
            syncPickButtons();
            if (isRandomPick()) {
                rollSetup();
            } else {
                updateRollLine();
            }
            renderLifetimeStats();
            document.body.classList.add("home-active");
            state.target = chooseTarget();
            renderTarget();
            showScreen(introSeen() ? "home" : "intro");
