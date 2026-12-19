            // Board size is chosen by the player and stays fixed for the whole
            // game. The level curve changes the levers inside that board.
            function getBoardDimensions() {
                const cols = validGrid(state.grid);
                return { cols, rows: cols, total: cols * cols };
            }

            function formatLevelChip(level) {
                const { cols } = getBoardDimensions();
                const label =
                    (typeof getLang === "function" && getLang().level) || "Lv";
                return `${label} ${level} · ${cols}x${cols}`;
            }

            function levelAriaText(level) {
                const { cols } = getBoardDimensions();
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

            function formatCode() {
                return isNonstopFormat() ? "n" : isTimedFormat() ? "t" : "c";
            }

            // Trailing insights field: timed duration in seconds, 0 otherwise.
            function formatDurationField() {
                const n = isTimedFormat() ? Math.floor(Number(state.duration)) : 0;
                return Number.isFinite(n) ? Math.max(0, Math.min(n, 9999)) : 0;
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

            function getRoundTargetCount(config) {
                const bias = getAdaptiveTargetBias();
                state.targetBias = bias;
                return pickTargetCount(config, bias);
            }

            function activePool(items, count) {
                const pool = items.slice();
                shuffle(pool);
                return pool.slice(0, Math.max(1, Math.min(items.length, count)));
            }

            function chooseTarget(config) {
                const cfg = config || levelConfig(state.sessionRound || 1, state.grid, state.difficulty);
                const shapes = activePool(SHAPES, cfg.shapes);
                const colors = activePool(COLORS, cfg.colors);
                const shape = shapes[Math.floor(Math.random() * shapes.length)];
                const color = colors[Math.floor(Math.random() * colors.length)];
                state.pools = { shapes, colors };
                return { color, shape };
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
                const config = levelConfig(
                    state.sessionRound,
                    state.grid,
                    state.difficulty,
                );
                state.levelConfig = config;
                const { total } = getBoardDimensions();
                const items = [];
                state.target = chooseTarget(config);
                const { shapes, colors } = state.pools;

                const targetCount = getRoundTargetCount(config);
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

                    const shapeCluster =
                        config.clusterRate > 0
                            ? makeShapeCluster(
                                  state.target,
                                  shapes,
                                  colors,
                              )
                            : null;
                    while (items.length < total) {
                        const tile = pickShapeDistractor(
                            config,
                            state.target,
                            shapes,
                            colors,
                            Math.random,
                            shapeCluster,
                        );
                        items.push({
                            id: cryptoRandomId(),
                            color: tile.color,
                            shape: tile.shape,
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

                    const colorCluster =
                        config.clusterRate > 0
                            ? makeDecoyCluster(
                                  state.target,
                                  shapes,
                                  colors,
                              )
                            : null;
                    while (items.length < total) {
                        const tile = pickColorDistractor(
                            config,
                            state.target,
                            shapes,
                            colors,
                            Math.random,
                            colorCluster,
                        );
                        items.push({
                            id: cryptoRandomId(),
                            color: tile.color,
                            shape: tile.shape,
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
