            // Layered home: one-time intro, the Random/Manual pick, the dice
            // re-roll and the How-to-play dialog. The roll writes the four
            // setup values (plus duration for Timed) into state, so every
            // screen below — results, stats, best scores — reads the resolved
            // values, never a "random" placeholder.

            const DIFFICULTY_KEYS = ["easy", "medium", "hard", "extraHard"];
            const FORMAT_KEYS = ["classic", "nonstop", "timed"];

            function isRandomPick() {
                return state.pick !== "manual";
            }

            function rollSummaryText() {
                const t = getLang();
                const format = gameFormat();
                const formatText =
                    format === "timed"
                        ? `${formatLabelFor(format)} ${durationLabel(state.duration)}`
                        : formatLabelFor(format);
                return [
                    `${state.grid}×${state.grid}`,
                    t[state.difficulty] || state.difficulty,
                    formatText,
                    isShapeMode() ? t.modeShape : t.modeColor,
                ].join(" · ");
            }

            function updateRollLine() {
                const text = rollSummaryText();
                if (els.rollText) els.rollText.textContent = text;
                if (els.rerollBtn) {
                    els.rerollBtn.setAttribute(
                        "aria-label",
                        `${getLang().reroll}: ${text}`,
                    );
                }
                if (els.rollStatus) els.rollStatus.textContent = text;
            }

            function syncPickButtons() {
                const buttons = els.pickButtons?.querySelectorAll("[data-pick]");
                buttons?.forEach((btn) => {
                    const active = btn.dataset.pick === state.pick;
                    btn.classList.toggle("active", active);
                    btn.setAttribute("aria-pressed", String(active));
                });
                if (els.rerollBtn) els.rerollBtn.hidden = !isRandomPick();
                if (els.rollLine) els.rollLine.hidden = !isRandomPick();
                if (els.manualPanel) els.manualPanel.hidden = isRandomPick();
            }

            function refreshSetupUi() {
                syncGridButtons();
                syncDifficultyButtons();
                syncModeButtons();
                syncFormatButtons();
                if (typeof updateModeLegend === "function") updateModeLegend();
                updateRollLine();
                if (state.target && !state.running) {
                    state.target = chooseTarget();
                    renderTarget();
                }
            }

            function rollSetup() {
                state.grid =
                    GRID_SIZES[randomInt(0, GRID_SIZES.length - 1)];
                state.difficulty =
                    DIFFICULTY_KEYS[randomInt(0, DIFFICULTY_KEYS.length - 1)];
                state.format =
                    FORMAT_KEYS[randomInt(0, FORMAT_KEYS.length - 1)];
                state.mode = randomInt(0, 1) === 0 ? "color" : "shape";
                state.duration =
                    TIMED_DURATIONS[randomInt(0, TIMED_DURATIONS.length - 1)];
                refreshSetupUi();
                if (typeof window.insights === "function")
                    window.insights(
                        "calm:roll",
                        `${state.grid}:${state.difficulty}:${state.format}:${state.mode}:${gameFormat() === "timed" ? state.duration : 0}`,
                    );
            }

            function setPick(pick) {
                const next = pick === "manual" ? "manual" : "random";
                if (next === state.pick) {
                    syncPickButtons();
                    return;
                }
                state.pick = next;
                // Switching back to Random draws a fresh set; switching to
                // Manual keeps the drawn values as the starting point.
                if (next === "random") rollSetup();
                savePrefs();
                syncPickButtons();
            }

            // --- one-time intro -------------------------------------------

            function introSeen() {
                try {
                    const parsed = JSON.parse(
                        localStorage.getItem(INTRO_KEY),
                    );
                    return !!(parsed && parsed.seen);
                } catch (_) {
                    return false;
                }
            }

            function markIntroSeen() {
                try {
                    localStorage.setItem(
                        INTRO_KEY,
                        JSON.stringify({ seen: true }),
                    );
                } catch (_) {
                    if (typeof window.insights === "function")
                        window.insights("calm:save_failed", "intro");
                }
            }

            function clearIntroSeen() {
                try {
                    localStorage.removeItem(INTRO_KEY);
                } catch (_) {}
            }

            // --- How-to-play dialog ---------------------------------------

            let introDialogReturn = null;

            function introDialogFocusables() {
                if (!els.introDialog) return [];
                return Array.from(
                    els.introDialog.querySelectorAll(
                        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
                    ),
                ).filter(
                    (el) =>
                        !el.disabled &&
                        !el.hidden &&
                        el.getClientRects().length > 0,
                );
            }

            function openIntroDialog(trigger) {
                if (!els.introDialog || !els.introDialog.hidden) return;
                introDialogReturn = trigger || document.activeElement;
                if (els.introResetBtn) {
                    els.introResetBtn.disabled = false;
                    els.introResetBtn.textContent = getLang().introReset;
                }
                els.introDialog.hidden = false;
                els.introDialog.classList.add("active");
                if (typeof window.insights === "function")
                    window.insights(
                        "calm:intro",
                        trigger === els.pauseHelpBtn ? "pause" : "topbar",
                    );
                (els.introCloseBtn || introDialogFocusables()[0])?.focus();
            }

            function closeIntroDialog() {
                if (!els.introDialog || els.introDialog.hidden) return;
                els.introDialog.hidden = true;
                els.introDialog.classList.remove("active");
                const back = introDialogReturn;
                introDialogReturn = null;
                if (back && document.contains(back) && back.focus) {
                    back.focus({ preventScroll: true });
                }
            }

            function trapIntroDialogFocus(event) {
                const items = introDialogFocusables();
                if (!items.length) return;
                const first = items[0];
                const last = items[items.length - 1];
                const active = document.activeElement;
                if (!els.introDialog.contains(active)) {
                    event.preventDefault();
                    first.focus();
                } else if (event.shiftKey && active === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && active === last) {
                    event.preventDefault();
                    first.focus();
                }
            }

            // --- the die ----------------------------------------------------

            // Cube orientation that brings each face to the viewer, in
            // degrees of rotateX / rotateY. Faces are laid out so opposites
            // sum to 7 (1-6, 2-5, 3-4).
            const DIE_ORIENT = {
                1: [0, 0],
                2: [-90, 0],
                3: [0, -90],
                4: [0, 90],
                5: [90, 0],
                6: [0, 180],
            };
            let dieSpinX = 0;
            let dieSpinY = 0;

            // Whole turns are identity, so adding them keeps the landed face
            // exact while the transition still tumbles through several turns.
            function spinDie(value) {
                const cube = document.getElementById("dieCube");
                if (!cube) return;
                const n =
                    value >= 1 && value <= 6
                        ? Math.round(value)
                        : randomInt(1, 6);
                const [bx, by] = DIE_ORIENT[n];
                dieSpinX = (dieSpinX + 360) % 36000;
                dieSpinY = (dieSpinY + 360) % 36000;
                cube.style.transform = `rotateX(${bx + dieSpinX}deg) rotateY(${by + dieSpinY}deg)`;
            }

            // --- language menu --------------------------------------------

            function toggleLangMenu(open) {
                if (!els.langMenu || !els.langBtn) return;
                const next =
                    typeof open === "boolean" ? open : els.langMenu.hidden;
                els.langMenu.hidden = !next;
                els.langBtn.setAttribute("aria-expanded", String(next));
                if (next) {
                    const current = els.langMenu.querySelector(
                        `[data-language="${state.language}"]`,
                    );
                    (current ||
                        els.langMenu.querySelector("[data-language]"))?.focus();
                }
            }
