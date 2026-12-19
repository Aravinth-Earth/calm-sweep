            function chooseTarget() {
                const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
                const color = COLORS[Math.floor(Math.random() * COLORS.length)];
                return { color, shape };
            }

            // Cap the grid at 7x7: that is the largest square that keeps
            // every tile reachable and comfortably tappable on a phone.
            const MAX_GRID_SIZE = 7;
            const MIN_TILE_SIZE = 40;

            // Pick the largest grid that still gives each tile ~40px in the
            // space between the HUD and the controls. On tall phones and
            // monitors this is the 7x7 cap; on a short landscape phone it
            // shrinks so the whole grid stays visible and tappable.
            function computeGridCap() {
                const wrap = els.boardWrapper;
                if (!wrap) return MAX_GRID_SIZE;
                const cs = getComputedStyle(wrap);
                const availW =
                    wrap.clientWidth -
                    parseFloat(cs.paddingLeft) -
                    parseFloat(cs.paddingRight);
                const availH =
                    wrap.clientHeight -
                    parseFloat(cs.paddingTop) -
                    parseFloat(cs.paddingBottom);
                const side = Math.min(availW, availH);
                if (!(side > 0)) return MAX_GRID_SIZE;
                const vmin = Math.min(window.innerWidth, window.innerHeight);
                const gap = Math.min(10, Math.max(4, 0.014 * vmin));
                const room = side;
                let cols = 3;
                for (let next = 4; next <= MAX_GRID_SIZE; next++) {
                    if ((room - (next - 1) * gap) / next < MIN_TILE_SIZE) {
                        break;
                    }
                    cols = next;
                }
                return cols;
            }

            function getBoardDimensions(level) {
                const cap = Math.min(MAX_GRID_SIZE, state.gridCap || MAX_GRID_SIZE);
                const size = Math.min(cap, 3 + Math.floor((level - 1) / 5));
                return { cols: size, rows: size, total: size * size };
            }

            function formatLevelChip(level) {
                const { cols } = getBoardDimensions(level);
                const label =
                    (typeof getLang === "function" && getLang().level) || "Lv";
                return `${label} ${level} · ${cols}x${cols}`;
            }

            function levelAriaText(level) {
                const { cols } = getBoardDimensions(level);
                return state.language === "ta"
                    ? `${getLang().level} ${level}, ${cols} × ${cols}`
                    : `Level ${level}, ${cols} by ${cols}`;
            }

            function difficultyCode(difficulty) {
                return (
                    {
                        easy: "e",
                        medium: "m",
                        hard: "h",
                        extraHard: "x",
                    }[difficulty] || "e"
                );
            }

            function modeCode() {
                return isShapeMode() ? "s" : "c";
            }

            function progress(level, start, span) {
                return Math.max(0, Math.min(1, (level - start) / span));
            }

            // Target count: unchanged while the grid unlocks; after 7x7 is
            // reached, density ramps from ~27% to ~38% (13 to 19 targets on
            // 49 tiles) in a narrow ±1 band so rounds stay comparable.
            function getTargetRange(total, level) {
                if (level < 21) {
                    const minTargets = Math.max(4, Math.floor(total * 0.22));
                    const maxTargets = Math.max(
                        minTargets + 1,
                        Math.floor(total * 0.34),
                    );
                    return { min: minTargets, max: maxTargets };
                }
                const p = progress(level, 21, 29);
                const center = Math.round(total * (0.27 + 0.11 * p));
                return {
                    min: Math.max(4, center - 1),
                    max: Math.min(total - 1, center + 1),
                };
            }

            // Extra chance a colour+shape distractor is biased to share
            // exactly one feature with the target. Starts after the first two
            // grid steps; including the natural overlap that lands near 55%
            // of distractors sharing one feature by level 50.
            function getNearMissShare(level) {
                return 0.4 * progress(level, 11, 39);
            }

            function getSecondsPerTarget(level, difficulty) {
                const p = progress(level, 21, 29);
                return Math.max(0.8, difficulty.secondsPerTarget * (1 - 0.18 * p));
            }

            function computeRoundDuration(
                targetCount,
                level,
                difficulty,
                bonusSeconds = 0,
            ) {
                const base = Math.max(
                    difficulty.minTime,
                    targetCount * getSecondsPerTarget(level, difficulty),
                );
                const bonus = Math.min(
                    Math.max(0, bonusSeconds || 0),
                    Math.max(0, difficulty.bonusCap || 0),
                );
                return Math.round((base + bonus) * 10) / 10;
            }

            function getFlowTier() {
                return Math.min(2, Math.floor(state.flowStreak / 3));
            }

            // Gentle, bounded adaptation: three clean rounds add a target,
            // six add two; two or more wrong taps in a cleared round ease the
            // next round by one. Any wrong tap restarts the clean streak.
            function getAdaptiveTargetBias() {
                if (state.flowStreak >= 6) return 2;
                if (state.flowStreak >= 3) return 1;
                if (state.lastRoundWrong >= 2) return -1;
                return 0;
            }

            function getRoundTargetCount(total, level) {
                const range = getTargetRange(total, level);
                const bias = getAdaptiveTargetBias();
                state.targetBias = bias;
                const count = randomInt(range.min, range.max) + bias;
                return Math.max(4, Math.min(total - 2, count));
            }

            function updateFlowBadge() {
                if (!els.flowBadge) return;
                if (state.flowStreak > 0) {
                    els.flowBadge.hidden = false;
                    els.flowBadge.textContent = `${getLang().flow} ×${Math.min(state.flowStreak, 9)}`;
                } else {
                    els.flowBadge.hidden = true;
                    els.flowBadge.textContent = "";
                }
            }

            function buildItems() {
                const { total } = getBoardDimensions(state.sessionRound);
                const items = [];
                state.target = chooseTarget();

                const targetCount = getRoundTargetCount(
                    total,
                    state.sessionRound,
                );
                state.targetCount = targetCount;

                if (isShapeMode()) {
                    for (let i = 0; i < targetCount; i++) {
                        items.push({
                            id: cryptoRandomId(),
                            color: state.target.color,
                            shape: state.target.shape,
                            isTarget: true,
                            done: false,
                        });
                    }

                    while (items.length < total) {
                        const shape = SHAPES[
                            Math.floor(Math.random() * SHAPES.length)
                        ];
                        if (shape.name === state.target.shape.name) continue;

                        const color = COLORS[
                            Math.floor(Math.random() * COLORS.length)
                        ];
                        items.push({
                            id: cryptoRandomId(),
                            color,
                            shape,
                            isTarget: false,
                            done: false,
                        });
                    }
                } else {
                    for (let i = 0; i < targetCount; i++) {
                        items.push({
                            id: cryptoRandomId(),
                            color: state.target.color,
                            shape: state.target.shape,
                            isTarget: true,
                            done: false,
                        });
                    }

                    const nearMiss = getNearMissShare(state.sessionRound);
                    while (items.length < total) {
                        let color;
                        let shape;
                        if (Math.random() < nearMiss) {
                            if (Math.random() < 0.5) {
                                color = state.target.color;
                                do {
                                    shape =
                                        SHAPES[
                                            Math.floor(
                                                Math.random() * SHAPES.length,
                                            )
                                        ];
                                } while (
                                    shape.name === state.target.shape.name
                                );
                            } else {
                                shape = state.target.shape;
                                do {
                                    color =
                                        COLORS[
                                            Math.floor(
                                                Math.random() * COLORS.length,
                                            )
                                        ];
                                } while (
                                    color.name === state.target.color.name
                                );
                            }
                        } else {
                            do {
                                color =
                                    COLORS[
                                        Math.floor(
                                            Math.random() * COLORS.length,
                                        )
                                    ];
                                shape =
                                    SHAPES[
                                        Math.floor(Math.random() * SHAPES.length)
                                    ];
                            } while (
                                color.name === state.target.color.name &&
                                shape.name === state.target.shape.name
                            );
                        }

                        items.push({
                            id: cryptoRandomId(),
                            color,
                            shape,
                            isTarget: false,
                            done: false,
                        });
                    }
                }

                shuffle(items);
                state.items = items;
                state.itemMap = new Map(items.map((i) => [i.id, i]));
                state.targetsRemaining = targetCount;
            }

