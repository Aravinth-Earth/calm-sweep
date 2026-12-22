            const els = {
                home: document.getElementById("home"),
                gameWrap: document.getElementById("gameWrap"),
                results: document.getElementById("results"),
                stats: document.getElementById("stats"),
                board: document.getElementById("board"),
                boardWrapper: document.querySelector(".board-wrapper"),
                gameActions: document.querySelector(".game-actions"),
                targetRemaining: document.getElementById("targetRemaining"),
                targetCountNum: document.getElementById("targetCountNum"),
                targetCountUnit: document.getElementById("targetCountUnit"),
                targetCountStatus: document.getElementById("targetCountStatus"),
                levelChip: document.getElementById("levelChip"),
                bonusChip: document.getElementById("bonusChip"),
                targetShape: document.getElementById("targetShape"),
                targetShapeBox: document.getElementById("targetShapeBox"),
                ring: document.getElementById("ring"),
                ringProgress: document.getElementById("ringProgress"),
                timeText: document.getElementById("timeText"),
                roundValue: document.getElementById("roundValue"),
                scoreValue: document.getElementById("scoreValue"),
                hitsValue: document.getElementById("hitsValue"),
                wrongValue: document.getElementById("wrongValue"),
                remainingValue: document.getElementById("remainingValue"),
                statsBar: document.getElementById("statsBar"),
                statsToggleBtn: document.getElementById("statsToggleBtn"),
                pauseBtn: document.getElementById("pauseBtn"),
                pauseOverlay: document.getElementById("pauseOverlay"),
                resumeBtn: document.getElementById("resumeBtn"),
                lifetimeStats: document.getElementById("lifetimeStats"),
                statsHistory: document.getElementById("statsHistory"),
                statsRecords: document.getElementById("statsRecords"),
                statsTotalsTitle: document.getElementById("statsTotalsTitle"),
                statsSoundTitle: document.getElementById("statsSoundTitle"),
                soundStats: document.getElementById("soundStats"),
                statsNote: document.getElementById("statsNote"),
                resultsGrid: document.getElementById("resultsGrid"),
                resultCard: document.getElementById("resultCard"),
                levelBreak: document.getElementById("levelBreak"),
                levelBreakTitle: document.getElementById("levelBreakTitle"),
                levelBreakPace: document.getElementById("levelBreakPace"),
                levelBreakPaceStat: document.getElementById("levelBreakPaceStat"),
                levelBreakCarry: document.getElementById("levelBreakCarry"),
                levelBreakCarryStat: document.getElementById("levelBreakCarryStat"),
                nextLevelBtn: document.getElementById("nextLevelBtn"),
                endSessionBtn: document.getElementById("endSessionBtn"),
                copyResultBtn: document.getElementById("copyResultBtn"),
                copyResultBtnLabel: document.getElementById("copyResultBtnLabel"),
                flowBadge: document.getElementById("flowBadge"),
                gameNoteText: document.getElementById("gameNoteText"),
                soundBtn: document.getElementById("soundBtn"),
                helpBtn: document.getElementById("helpBtn"),
                langBtn: document.getElementById("langBtn"),
                langMenu: document.getElementById("langMenu"),
                intro: document.getElementById("intro"),
                introStartBtn: document.getElementById("introStartBtn"),
                introDialog: document.getElementById("introDialog"),
                introCloseBtn: document.getElementById("introCloseBtn"),
                introGotItBtn: document.getElementById("introGotItBtn"),
                introResetBtn: document.getElementById("introResetBtn"),
                pauseHelpBtn: document.getElementById("pauseHelpBtn"),
                pickButtons: document.getElementById("pickButtons"),
                rerollBtn: document.getElementById("rerollBtn"),
                rollLine: document.getElementById("rerollBtn"),
                rollText: document.getElementById("rollText"),
                rollStatus: document.getElementById("rollStatus"),
                manualPanel: document.getElementById("manualPanel"),
                startBtn: document.getElementById("startBtn"),
                viewStatsBtn: document.getElementById("viewStatsBtn"),
                restartBtn: document.getElementById("restartBtn"),
                backBtn: document.getElementById("backBtn"),
                homeBtn: document.getElementById("homeBtn"),
                gameHomeBtn: document.getElementById("gameHomeBtn"),
                playAgainBtn: document.getElementById("playAgainBtn"),
                resetStatsBtn: document.getElementById("resetStatsBtn"),
                statsBackBtn: document.getElementById("statsBackBtn"),
                gridButtons: document.getElementById("gridButtons"),
                difficultyButtons: document.getElementById("difficultyButtons"),
                languageButtons: document.getElementById("langMenu"),
                modeButtons: document.getElementById("modeButtons"),
                formatButtons: document.getElementById("formatButtons"),
                formatDesc: document.getElementById("formatDesc"),
                durationRow: document.getElementById("durationRow"),
                durationButtons: document.getElementById("durationButtons"),
                formatStats: document.getElementById("formatStats"),
                statsFormatTitle: document.getElementById("statsFormatTitle"),
            };

            const state = {
                soundOn: true,
                running: false,
                ended: false,
                paused: false,
                timerId: null,
                advanceId: null,
                startedAt: 0,
                timeLeft: ROUND_SECONDS,
                score: 0,
                hits: 0,
                wrong: 0,
                targetCount: 0,
                sessionRound: 1,
                grid: DEFAULT_GRID,
                levelConfig: null,
                gameId: null,
                _gameStartedAt: 0,
                _gameEndedSent: false,
                roundsCleared: 0,
                bonusSeconds: 0,
                _roundBonus: 0,
                roundWrong: 0,
                flowStreak: 0,
                bestFlowStreak: 0,
                lastRoundWrong: 0,
                targetBias: 0,
                _roundCleared: false,
                awaitingNext: false,
                lastSession: null,
                roundDuration: ROUND_SECONDS,
                sessionStartedAt: 0,
                _pausedMs: 0,
                _pausedAt: 0,
                _roundPausedMs: 0,
                _playMs: 0,
                _timeSaved: 0,
                _bestLevelPace: null,
                _maxRoundWrong: 0,
                difficulty: "easy",
                mode: "color",
                format: "classic",
                duration: 300,
                pick: "random",
                language: 'en',
                items: [],
                itemMap: new Map(),
                targetsRemaining: 0,
                _lastP: 1,
                _lastHudUpdate: 0,
                _lastWarnSecond: 0,
                target: null,
            };

            function shapeName(shape) {
                return state.language === "ta" ? shape.nameTa : shape.name;
            }

            function colorName(color) {
                return state.language === "ta" ? color.nameTa : color.name;
            }

            function isShapeMode() {
                return state.mode === "shape";
            }

            function gameFormat() {
                return state.format === "nonstop" || state.format === "timed"
                    ? state.format
                    : "classic";
            }

            function isNonstopFormat() {
                return gameFormat() === "nonstop";
            }

            function isTimedFormat() {
                return gameFormat() === "timed";
            }

            function isContinuousFormat() {
                return gameFormat() !== "classic";
            }

            function createShapeSVG(shape, colorHex) {
                const style = colorHex ? ` style="color: ${colorHex};"` : "";
                return `
        <svg class="symbol" viewBox="0 0 100 100" aria-hidden="true"${style}>
          ${shape.svg}
        </svg>
      `;
            }

            function renderMiniShape(el, shape, colorHex) {
                const style = colorHex ? ` style="color:${colorHex};"` : "";
                el.innerHTML = `<svg viewBox="0 0 100 100" width="24" height="24" aria-hidden="true"${style}>${shape.svg}</svg>`;
            }

            function setSwatch(el, colorHex) {
                el.innerHTML = `<span style="display:block;width:18px;height:18px;border-radius:50%;background:${colorHex};box-shadow:0 0 0 2px rgba(255,255,255,0.08) inset, 0 0 18px ${colorHex}22;"></span>`;
            }

            function getDifficultyConfig() {
                return DIFFICULTIES[state.difficulty] || DIFFICULTIES.easy;
            }

