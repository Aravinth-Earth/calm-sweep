            // Pure level curve v3.
            //
            // Difficulty is a tier ladder, not a pile of continuous
            // exponentials. Every level advances one track by one visible
            // tier (pool size, ambiguity, target share, tempo, near twins,
            // carry, reshuffle). When the ladder is exhausted, only a slow
            // slack tail remains, so nothing ever gets "easier" again.
            //
            // The clock is derived from a small work model:
            //   budget = max(minTime, slack * work)
            //   work   = overhead + scan*N + tap*T (+ reshuffle rescans)
            // The preset only changes slack/ceilings; the board size changes
            // the work. Carry is a fraction of the work-model clock, so it
            // scales with grid and level instead of being a fixed 2s.
            const GRID_SIZES = [3, 4, 5, 6, 7];
            const DEFAULT_GRID = 3;

            const WORK = {
                overhead: 0.9,
                scan: 0.028,
                tap: 0.32,
                reshuffleRescan: 0.35,
            };

            const CURVE = {
                startShapes: 3,
                maxShapes: 7,
                startColors: 4,
                maxColors: 7,
                poolTiers: 7,
                ambiguityTiers: 8,
                shareTiers: 6,
                slackTiers: 7,
                twinTiers: 5,
                carryTiers: 5,
                reshuffleTiers: 9,
                clusterTiers: 5,
                clusterStep: 0.07,
                targetSpread: 0.35,
                carryStart: 0.16,
                carryFloor: 0.02,
                tailDepth: 0.14,
                tailTau: 180,
            };

            // Tiers 1-8: reshuffle after every N correct taps (ends at every 1).
            // Tier 9 is the extra-hard-only wrong-tap reshuffle flag.
            const RESHUFFLE_EVERY = [12, 9, 7, 5, 4, 3, 2, 1, 1];

            const TRACK_ORDER = [
                "pool",
                "ambiguity",
                "share",
                "slack",
                "twin",
                "cluster",
                "carry",
                "reshuffle",
            ];
            const TRACK_SIZES = {
                pool: CURVE.poolTiers,
                ambiguity: CURVE.ambiguityTiers,
                share: CURVE.shareTiers,
                slack: CURVE.slackTiers,
                twin: CURVE.twinTiers,
                cluster: CURVE.clusterTiers,
                carry: CURVE.carryTiers,
                reshuffle: CURVE.reshuffleTiers,
            };

            function buildTrackSchedule() {
                const remaining = { ...TRACK_SIZES };
                const schedule = [];
                for (;;) {
                    let any = false;
                    for (const track of TRACK_ORDER) {
                        if (remaining[track] > 0) {
                            schedule.push(track);
                            remaining[track] -= 1;
                            any = true;
                        }
                    }
                    if (!any) break;
                }
                return schedule;
            }
            const TRACK_SCHEDULE = buildTrackSchedule();

            function validGrid(value) {
                const n = Number(value);
                return GRID_SIZES.indexOf(n) !== -1 ? n : DEFAULT_GRID;
            }

            function rawWorkload(total, targetCount, reshuffleEvery = 0) {
                let work =
                    WORK.overhead +
                    total * WORK.scan +
                    Math.max(1, targetCount) * WORK.tap;
                if (reshuffleEvery > 0) {
                    const moves = Math.max(
                        0,
                        Math.floor((Math.max(1, targetCount) - 1) / reshuffleEvery),
                    );
                    work += moves * total * WORK.scan * WORK.reshuffleRescan;
                }
                return work;
            }

            function makeConfig(size, pace, level, tiers) {
                const total = size * size;
                const pool = Math.min(CURVE.poolTiers, tiers.pool || 0);
                const shapes = Math.min(
                    CURVE.maxShapes,
                    CURVE.startShapes + Math.ceil(pool / 2),
                );
                const colors = Math.min(
                    CURVE.maxColors,
                    CURVE.startColors + Math.floor(pool / 2),
                );

                const nearMiss =
                    pace.maxAmbiguity *
                    (Math.min(CURVE.ambiguityTiers, tiers.ambiguity || 0) /
                        CURVE.ambiguityTiers);
                const twinRaw =
                    pace.maxTwin *
                    (Math.min(CURVE.twinTiers, tiers.twin || 0) /
                        CURVE.twinTiers);
                const twin = Math.min(twinRaw, nearMiss);

                const shareTier = Math.min(
                    CURVE.shareTiers,
                    tiers.share || 0,
                );
                const share =
                    pace.shareStart -
                    (pace.shareStart - pace.shareFloor) *
                        (shareTier / CURVE.shareTiers);
                const targetCount = Math.max(
                    1,
                    Math.min(total - 2, Math.round(total * share)),
                );
                const spread = Math.max(
                    1,
                    Math.floor(targetCount * CURVE.targetSpread),
                );
                const targetMin = Math.max(1, targetCount - spread);
                const targetMax = Math.min(total - 2, targetCount + spread);

                const slackTier = Math.min(CURVE.slackTiers, tiers.slack || 0);
                let slack =
                    pace.slackStart -
                    (pace.slackStart - pace.slackFloor) *
                        (slackTier / CURVE.slackTiers);
                const tail = Math.max(0, tiers.tail || 0);
                if (tail > 0) {
                    slack *=
                        1 -
                        CURVE.tailDepth *
                            (1 - Math.exp(-tail / CURVE.tailTau));
                }

                const carryTier = Math.min(CURVE.carryTiers, tiers.carry || 0);
                const clusterTier = Math.min(CURVE.clusterTiers, tiers.cluster || 0);
                const clusterRate = clusterTier * CURVE.clusterStep;
                const carryFrac =
                    CURVE.carryStart -
                    (CURVE.carryStart - CURVE.carryFloor) *
                        (carryTier / CURVE.carryTiers);

                const reshuffleTier = Math.min(
                    CURVE.reshuffleTiers,
                    tiers.reshuffle || 0,
                );
                const reshuffleFloor = Math.max(
                    1,
                    Number(pace.minReshuffleEvery) || 1,
                );
                const reshuffleEvery =
                    reshuffleTier > 0
                        ? Math.max(
                              reshuffleFloor,
                              RESHUFFLE_EVERY[reshuffleTier - 1],
                          )
                        : 0;
                const reshuffleOnWrong =
                    reshuffleTier >= CURVE.reshuffleTiers &&
                    Boolean(pace.wrongReshuffle);
                // Probabilistic trigger: average cadence every N taps, scaled
                // down on smaller boards and on early levels so a 3x3 board
                // only reshuffles occasionally, never every round.
                const gridFactor = Math.min(1, Math.max(0.2, (size - 2) / 5));
                const levelFactor = 0.5 + 0.5 * Math.min(1, (level - 1) / 45);
                const reshuffleChance =
                    reshuffleEvery > 0
                        ? Math.min(
                              1,
                              (gridFactor * levelFactor) / reshuffleEvery,
                          )
                        : 0;

                // Reshuffle choreography length is itself a difficulty lever:
                // lower levels give a long, legible beat; high levels snap
                // through faster.
                const shuffleDecay = 1 - Math.exp(-Math.max(0, level - 1) / 30);
                const shuffleDuration = Math.round(
                    pace.shuffleStart -
                        (pace.shuffleStart - pace.shuffleFloor) * shuffleDecay,
                );

                const nominalBase = Math.max(
                    pace.minTime,
                    rawWorkload(total, targetCount, reshuffleEvery) * slack,
                );
                const bonusCap =
                    Math.round(nominalBase * carryFrac * 10) / 10;

                return {
                    grid: size,
                    total,
                    level,
                    shapes,
                    colors,
                    targetCount,
                    targetMin,
                    targetMax,
                    nearMiss,
                    twin,
                    clusterRate,
                    slack,
                    carryFrac,
                    reshuffleEvery,
                    reshuffleOnWrong,
                    reshuffleChance,
                    shuffleDuration,
                    tail,
                    secondsPerTarget:
                        Math.round((nominalBase / targetCount) * 100) / 100,
                    minTime: pace.minTime,
                    bonusCap: Math.max(0, bonusCap),
                    tiers: { ...tiers },
                };
            }

            function visibleSig(config) {
                return [
                    config.shapes,
                    config.colors,
                    config.targetCount,
                    config.targetMin,
                    config.targetMax,
                    config.twin.toFixed(2),
                    config.nearMiss.toFixed(2),
                    config.clusterRate.toFixed(2),
                    config.secondsPerTarget.toFixed(2),
                    config.reshuffleEvery,
                    config.reshuffleOnWrong ? 1 : 0,
                    config.bonusCap.toFixed(1),
                    roundBudget(config, config.targetCount, 0).toFixed(1),
                ].join("|");
            }

            // Per grid×pace cache so the skip-invisible-events logic runs once.
            const CURVE_CACHE = new Map();

            function buildCurveUpTo(size, pace, level) {
                const key = `${size}:${pace.label}:${pace.slackStart}`;
                let entry = CURVE_CACHE.get(key);
                if (!entry) {
                    entry = {
                        configs: [],
                        tiers: {
                            pool: 0,
                            ambiguity: 0,
                            share: 0,
                            slack: 0,
                            twin: 0,
                            cluster: 0,
                            carry: 0,
                            reshuffle: 0,
                        },
                        nextEvent: 0,
                        tail: 0,
                    };
                    CURVE_CACHE.set(key, entry);
                }
                while (entry.configs.length < level) {
                    const lvl = entry.configs.length + 1;
                    if (lvl === 1) {
                        entry.configs.push(
                            makeConfig(size, pace, 1, entry.tiers),
                        );
                        continue;
                    }
                    const prev = entry.configs[entry.configs.length - 1];
                    const prevSig = visibleSig(prev);
                    if (entry.nextEvent < TRACK_SCHEDULE.length) {
                        const attempt = { ...entry.tiers };
                        let event = entry.nextEvent;
                        let next = null;
                        while (event < TRACK_SCHEDULE.length) {
                            const track = TRACK_SCHEDULE[event];
                            event += 1;
                            attempt[track] = (attempt[track] || 0) + 1;
                            const candidate = makeConfig(
                                size,
                                pace,
                                lvl,
                                attempt,
                            );
                            if (visibleSig(candidate) !== prevSig) {
                                next = candidate;
                                break;
                            }
                        }
                        if (next) {
                            entry.tiers = attempt;
                            entry.nextEvent = event;
                            entry.configs.push(next);
                            continue;
                        }
                        entry.nextEvent = event;
                    }
                    entry.tail += 1;
                    entry.configs.push(
                        makeConfig(size, pace, lvl, {
                            ...entry.tiers,
                            tail: entry.tail,
                        }),
                    );
                }
                return entry.configs[level - 1];
            }

            function levelConfig(level, grid, difficultyKey) {
                const paceKey =
                    difficultyKey && DIFFICULTIES[difficultyKey]
                        ? difficultyKey
                        : "easy";
                const pace = DIFFICULTIES[paceKey];
                const size = validGrid(grid);
                const lvl = Math.max(1, Math.floor(Number(level) || 1));
                return buildCurveUpTo(size, pace, lvl);
            }

            // Draw this round's target count uniformly from the config's
            // range (plus the Flow bias). Always at least one target and at
            // least two distractors so the board is never degenerate.
            function pickTargetCount(config, bias = 0, rand = Math.random) {
                const cap = Math.max(1, config.total - 2);
                const rawMin =
                    config.targetMin != null
                        ? config.targetMin
                        : config.targetCount;
                const rawMax =
                    config.targetMax != null
                        ? config.targetMax
                        : config.targetCount;
                const lo = Math.min(
                    cap,
                    Math.max(1, Math.round(rawMin) + Math.round(bias || 0)),
                );
                const hi = Math.min(
                    cap,
                    Math.max(lo, Math.round(rawMax) + Math.round(bias || 0)),
                );
                const n = lo + Math.floor(rand() * (hi - lo + 1));
                return Math.max(1, Math.min(cap, n));
            }

            // One roll for the per-tap reshuffle chance.
            function rollReshuffle(config, rand = Math.random) {
                if (!config || !(config.reshuffleChance > 0)) return false;
                return rand() < config.reshuffleChance;
            }

            function roundBudget(config, targetCount, bonusSeconds = 0) {
                const base = Math.max(
                    config.minTime,
                    rawWorkload(
                        config.total,
                        targetCount,
                        config.reshuffleEvery || 0,
                    ) * config.slack,
                );
                const bonus = Math.min(
                    Math.max(0, bonusSeconds || 0),
                    Math.max(0, config.bonusCap || 0),
                );
                return Math.round((base + bonus) * 10) / 10;
            }
