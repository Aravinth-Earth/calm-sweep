            // Pure distractor samplers. The level config decides how often a
            // distractor is a "near twin" (exactly one feature differs, and it
            // is the neighbouring one) versus a far one-feature miss or a
            // clear two-feature mismatch. Kept free of DOM and state so tests
            // can drive them with a seeded random function.
            const COLOR_BY_NAME = new Map(
                COLORS.map((color) => [color.name, color]),
            );

            function clampProbability(value) {
                const n = Number(value);
                return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
            }

            function nearShapeFor(shape) {
                return (shape && NEAR_SHAPES[shape.name]) || null;
            }

            function nearColorOptions(color) {
                const names = (color && COLOR_NEIGHBORS[color.name]) || [];
                return names
                    .map((name) => COLOR_BY_NAME.get(name))
                    .filter(Boolean);
            }

            function pickOtherFrom(pool, excludeName, rand) {
                const allowed = pool.filter((item) => item.name !== excludeName);
                if (!allowed.length)
                    return pool[Math.floor(rand() * pool.length)];
                return allowed[Math.floor(rand() * allowed.length)];
            }

            // Pure decoy-family builders. A decoy cluster is one wrong
            // colour+shape repeated across several distractors so the board
            // carries a false "family" instead of independent noise. It
            // always shares exactly one feature with the target.
            function makeDecoyCluster(target, shapes, colors, rand = Math.random) {
                const nearShape = nearShapeFor(target.shape);
                const nearColors = nearColorOptions(target.color);
                const otherShapes = shapes.filter(
                    (s) => s.name !== target.shape.name,
                );
                const otherColors = colors.filter(
                    (c) => c.name !== target.color.name,
                );
                const options = [];
                if (nearShape) {
                    options.push({ color: target.color, shape: nearShape });
                    const nc = nearColors.length
                        ? nearColors[Math.floor(rand() * nearColors.length)]
                        : null;
                    if (nc) options.push({ color: nc, shape: target.shape });
                }
                if (otherShapes.length) {
                    options.push({
                        color: target.color,
                        shape: otherShapes[Math.floor(rand() * otherShapes.length)],
                    });
                }
                options.push({
                    color: otherColors.length
                        ? otherColors[Math.floor(rand() * otherColors.length)]
                        : target.color,
                    shape: target.shape,
                });
                return options[Math.floor(rand() * options.length)];
            }

            function makeShapeCluster(target, shapes, colors, rand = Math.random) {
                const nearShape = nearShapeFor(target.shape);
                const otherShapes = shapes.filter(
                    (s) => s.name !== target.shape.name,
                );
                const shape =
                    nearShape ||
                    otherShapes[Math.floor(rand() * otherShapes.length)] ||
                    target.shape;
                const color =
                    colors[Math.floor(rand() * colors.length)] || target.color;
                return { color, shape };
            }

            // Colour+shape mode: twin first, then far near-miss, then a tile
            // that differs in both features. The result is never the target.
            function pickColorDistractor(
                config,
                target,
                shapes,
                colors,
                rand = Math.random,
                cluster = null,
            ) {
                const clusterRate = clampProbability(config && config.clusterRate);
                const totalShare = clampProbability(config && config.nearMiss);
                const twin = Math.min(
                    clampProbability(config && config.twin),
                    totalShare,
                );
                if (cluster && clusterRate > 0 && rand() < clusterRate) {
                    return { color: cluster.color, shape: cluster.shape };
                }
                const nearShape = nearShapeFor(target.shape);
                const nearColors = nearColorOptions(target.color);
                const canTwin = Boolean(nearShape) && nearColors.length > 0;
                const roll = rand();

                if (roll < twin && canTwin) {
                    if (rand() < 0.5) {
                        return { color: target.color, shape: nearShape };
                    }
                    return {
                        color: nearColors[
                            Math.floor(rand() * nearColors.length)
                        ],
                        shape: target.shape,
                    };
                }

                if (roll >= twin && roll < totalShare) {
                    if (rand() < 0.5) {
                        return {
                            color: target.color,
                            shape: pickOtherFrom(shapes, target.shape.name, rand),
                        };
                    }
                    return {
                        color: pickOtherFrom(colors, target.color.name, rand),
                        shape: target.shape,
                    };
                }

                let color;
                let shape;
                let tries = 0;
                do {
                    color = colors[Math.floor(rand() * colors.length)];
                    shape = shapes[Math.floor(rand() * shapes.length)];
                    tries += 1;
                } while (
                    tries < 32 &&
                    color.name === target.color.name &&
                    shape.name === target.shape.name
                );
                if (
                    color.name === target.color.name &&
                    shape.name === target.shape.name
                ) {
                    // Degenerate random source or tiny pool: force a
                    // one-feature difference rather than return the target.
                    return {
                        color: target.color,
                        shape: pickOtherFrom(shapes, target.shape.name, rand),
                    };
                }
                return { color, shape };
            }

            // Shape-only mode: colour is ignored, so ambiguity is the near
            // shape twin sharing the target's silhouette family.
            function pickShapeDistractor(
                config,
                target,
                shapes,
                colors,
                rand = Math.random,
                cluster = null,
            ) {
                const clusterRate = clampProbability(config && config.clusterRate);
                if (cluster && clusterRate > 0 && rand() < clusterRate) {
                    return { color: cluster.color, shape: cluster.shape };
                }
                const twin = clampProbability(config && config.twin);
                const nearShape = nearShapeFor(target.shape);
                let shape;
                if (nearShape && rand() < twin) {
                    shape = nearShape;
                } else {
                    shape = pickOtherFrom(shapes, target.shape.name, rand);
                    if (shape.name === target.shape.name) {
                        shape =
                            nearShape ||
                            SHAPES.find((s) => s.name !== target.shape.name) ||
                            shape;
                    }
                }
                const color =
                    colors[Math.floor(rand() * colors.length)] || target.color;
                return { color, shape };
            }
