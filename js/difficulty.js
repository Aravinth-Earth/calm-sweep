            // Pure level curve. The player picks a fixed board size and a pace;
            // every level then moves the levers slowly toward their ceilings:
            // more symbols, more targets per tile, more near-miss distractors,
            // less time per target and less carried time. There is no hard
            // plateau at level 50: the curve is asymptotic and keeps moving.
            const GRID_SIZES = [3, 4, 5, 6, 7];
            const DEFAULT_GRID = 3;
            const CURVE = {
                densityTau: 90,
                ambiguityTau: 80,
                timeTau: 60,
                bonusTau: 25,
                startDensity: 0.22,
                startShapes: 3,
                startColors: 4,
                shapeEveryLevels: 5,
                colorEveryLevels: 6,
                startBonus: 2,
            };

            function validGrid(value) {
                const n = Number(value);
                return GRID_SIZES.indexOf(n) !== -1 ? n : DEFAULT_GRID;
            }

            function levelConfig(level, grid, difficultyKey) {
                const pace = DIFFICULTIES[difficultyKey] || DIFFICULTIES.easy;
                const size = validGrid(grid);
                const total = size * size;
                const lvl = Math.max(1, Math.floor(Number(level) || 1));
                const t = lvl - 1;
                const approach = (tau) => 1 - Math.exp(-t / tau);

                const shapes = Math.min(
                    SHAPES.length,
                    CURVE.startShapes + Math.floor(t / CURVE.shapeEveryLevels),
                );
                const colors = Math.min(
                    COLORS.length,
                    CURVE.startColors + Math.floor(t / CURVE.colorEveryLevels),
                );

                const density =
                    CURVE.startDensity +
                    (pace.maxDensity - CURVE.startDensity) *
                        approach(CURVE.densityTau);
                const targetCount = Math.max(
                    2,
                    Math.min(total - 2, Math.round(total * density)),
                );

                // Probability that a colour+shape distractor shares exactly
                // one feature with the target. Never negative, approaches the
                // pace ceiling without ever pretending to pass it.
                const nearMiss = pace.maxAmbiguity * approach(CURVE.ambiguityTau);

                const secondsPerTarget =
                    pace.floorSecondsPerTarget +
                    (pace.secondsPerTarget - pace.floorSecondsPerTarget) *
                        Math.exp(-t / CURVE.timeTau);

                const bonusCap =
                    Math.round(
                        CURVE.startBonus * Math.exp(-t / CURVE.bonusTau) * 10,
                    ) / 10;

                return {
                    grid: size,
                    total,
                    level: lvl,
                    shapes,
                    colors,
                    targetCount,
                    nearMiss,
                    secondsPerTarget,
                    minTime: pace.minTime,
                    bonusCap: Math.max(0, bonusCap),
                };
            }

            function roundBudget(config, targetCount, bonusSeconds = 0) {
                const base = Math.max(
                    config.minTime,
                    targetCount * config.secondsPerTarget,
                );
                const bonus = Math.min(
                    Math.max(0, bonusSeconds || 0),
                    Math.max(0, config.bonusCap || 0),
                );
                return Math.round((base + bonus) * 10) / 10;
            }
