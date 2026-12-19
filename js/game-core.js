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
                const gap = Math.min(6, Math.max(2, 0.008 * vmin));
                const pad = Math.min(10, Math.max(2, 0.008 * vmin));
                const room = side - 2 * pad - 2; // board padding + border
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
                return `Lv ${level} · ${cols}x${cols}`;
            }

            function buildItems() {
                const { total } = getBoardDimensions(state.sessionRound);
                const items = [];
                state.target = chooseTarget();

                const minTargets = Math.max(4, Math.floor(total * 0.22));
                const maxTargets = Math.max(
                    minTargets + 1,
                    Math.floor(total * 0.34),
                );
                const targetCount = randomInt(minTargets, maxTargets);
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

                    while (items.length < total) {
                        const color =
                            COLORS[Math.floor(Math.random() * COLORS.length)];
                        const shape =
                            SHAPES[Math.floor(Math.random() * SHAPES.length)];
                        const isTarget =
                            color.name === state.target.color.name &&
                            shape.name === state.target.shape.name;
                        if (isTarget) continue;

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

