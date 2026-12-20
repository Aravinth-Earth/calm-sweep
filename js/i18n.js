            function getLang() {
                return LANGUAGES[state.language] || LANGUAGES.en;
            }

            function inferLanguage() {
                const navLang = (navigator.language || navigator.userLanguage || "en")
                    .toLowerCase();
                if (navLang.startsWith("ta")) return "ta";
                return "en";
            }

            function loadPrefs() {
                try {
                    const parsed = JSON.parse(localStorage.getItem(PREFS_KEY));
                    if (parsed && typeof parsed === "object") return parsed;
                } catch (_) {}
                return {
                    difficulty: "easy",
                    grid: DEFAULT_GRID,
                    mode: "color",
                    format: "classic",
                    duration: 300,
                    pick: "random",
                    sound: true,
                    language: inferLanguage(),
                };
            }

            function savePrefs() {
                // Same unclassified DOMException risk as the stats write; keep
                // the preference flip usable and name the failing write.
                try {
                    localStorage.setItem(
                        PREFS_KEY,
                        JSON.stringify({
                            difficulty: state.difficulty,
                            grid: state.grid,
                            mode: state.mode,
                            format: gameFormat(),
                            duration: state.duration,
                            pick: state.pick === "manual" ? "manual" : "random",
                            sound: state.soundOn,
                            language: state.language,
                        }),
                    );
                } catch (_) {
                    if (typeof window.insights === "function")
                        window.insights("calm:save_failed", "prefs");
                }
            }

            function syncGridButtons() {
                const buttons = els.gridButtons?.querySelectorAll("[data-grid]");
                buttons?.forEach((btn) => {
                    const active = Number(btn.dataset.grid) === state.grid;
                    btn.classList.toggle("active", active);
                    btn.setAttribute("aria-pressed", String(active));
                });
            }

            function syncModeButtons() {
                const buttons = els.modeButtons?.querySelectorAll(
                    "[data-mode]",
                );
                buttons?.forEach((btn) => {
                    const active = btn.dataset.mode === state.mode;
                    btn.classList.toggle("active", active);
                    btn.setAttribute("aria-pressed", String(active));
                });
            }

            function syncFormatButtons() {
                const buttons = els.formatButtons?.querySelectorAll(
                    "[data-format]",
                );
                buttons?.forEach((btn) => {
                    const active = btn.dataset.format === gameFormat();
                    btn.classList.toggle("active", active);
                    btn.setAttribute("aria-pressed", String(active));
                });
                const durations = els.durationButtons?.querySelectorAll(
                    "[data-duration]",
                );
                durations?.forEach((btn) => {
                    const active = Number(btn.dataset.duration) === state.duration;
                    btn.classList.toggle("active", active);
                    btn.setAttribute("aria-pressed", String(active));
                });
                if (els.durationRow) {
                    els.durationRow.hidden = gameFormat() !== "timed";
                }
                if (els.formatDesc) {
                    const t = getLang();
                    els.formatDesc.textContent = isTimedFormat()
                        ? t.formatTimedDesc
                        : isNonstopFormat()
                          ? t.formatNonstopDesc
                          : t.formatClassicDesc;
                }
            }

            function formatLabelFor(format) {
                const t = getLang();
                return format === "timed"
                    ? (t.formatTimed ?? "Timed")
                    : format === "nonstop"
                      ? (t.formatNonstop ?? "Non-stop")
                      : (t.formatClassic ?? "Classic");
            }

            function durationLabel(seconds) {
                const mins = Math.round(Number(seconds) / 60);
                return state.language === "ta"
                    ? `${mins} நிமிடம்`
                    : `${mins} min`;
            }

            function syncLanguageButtons() {
                const buttons = els.languageButtons?.querySelectorAll(
                    "[data-language]",
                );
                buttons?.forEach((btn) => {
                    const active = btn.dataset.language === state.language;
                    btn.classList.toggle("active", active);
                    if (btn.getAttribute("role") === "menuitemradio") {
                        btn.setAttribute("aria-checked", String(active));
                    } else {
                        btn.setAttribute("aria-pressed", String(active));
                    }
                });
            }

            function updateModeLegend() {
                const nodes = document.querySelectorAll("[data-mode-legend]");
                if (!nodes.length) return;
                const t = getLang();
                const text = isShapeMode() ? t.legendShape : t.legendColor;
                nodes.forEach((node) => {
                    node.textContent = text;
                });
            }

            function applyLanguage() {
                const t = getLang();
                document.title = t.title;
                document.documentElement.lang = state.language === "ta" ? "ta" : "en";
                document.querySelectorAll("[data-i18n]").forEach((node) => {
                    const key = node.dataset.i18n;
                    if (typeof t[key] === "string") node.textContent = t[key];
                });
                document.querySelectorAll("[data-i18n-aria]").forEach((node) => {
                    const key = node.dataset.i18nAria;
                    if (typeof t[key] === "string") {
                        node.setAttribute("aria-label", t[key]);
                    }
                });
                syncGridButtons();
                syncDifficultyButtons();
                syncLanguageButtons();
                syncModeButtons();
                syncFormatButtons();
                renderLifetimeStats();
                if (state.target) {
                    renderTarget();
                }
                if (els.targetCountUnit) {
                    els.targetCountUnit.textContent = t.left;
                }
                if (els.targetCountStatus) {
                    els.targetCountStatus.textContent = `${state.targetsRemaining} ${t.left}`;
                }
                if (state.target && typeof updateHUD === "function") {
                    updateHUD();
                }
                if (typeof updateFlowBadge === "function") {
                    updateFlowBadge();
                }
                if (typeof updateModeLegend === "function") {
                    updateModeLegend();
                }
                if (typeof updateRollLine === "function") {
                    updateRollLine();
                }
                if (typeof updateGameNote === "function") {
                    updateGameNote();
                }
                if (
                    state.awaitingNext &&
                    typeof renderLevelBreak === "function"
                ) {
                    renderLevelBreak();
                }
            }

            function setLanguage(language) {
                state.language = language === "ta" ? "ta" : "en";
                savePrefs();
                syncLanguageButtons();
                applyLanguage();
            }
