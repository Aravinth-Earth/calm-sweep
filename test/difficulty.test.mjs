import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const ctx = vm.createContext({});
for (const file of ["js/data.js", "js/difficulty.js", "js/distractors.js"]) {
    vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, {
        filename: file,
    });
}
const {
    levelConfig,
    roundBudget,
    GRID_SIZES,
    DIFFICULTIES,
    SHAPES,
    COLORS,
    NEAR_SHAPES,
    COLOR_NEIGHBORS,
    nearColorOptions,
    pickColorDistractor,
    pickShapeDistractor,
    pickTargetCount,
    rawWorkload,
    rollReshuffle,
    makeDecoyCluster,
    makeShapeCluster,
} = vm.runInContext(
    "({ levelConfig, roundBudget, GRID_SIZES, DIFFICULTIES, SHAPES, COLORS, NEAR_SHAPES, COLOR_NEIGHBORS, nearColorOptions, pickColorDistractor, pickShapeDistractor, pickTargetCount, rawWorkload, rollReshuffle, makeDecoyCluster, makeShapeCluster })",
    ctx,
);
const paces = Object.keys(DIFFICULTIES);

// Small deterministic PRNG so sampler tests are reproducible.
function lcg(seed) {
    let s = seed >>> 0;
    return () => {
        s = (1664525 * s + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

test("grid size is fixed and only valid sizes are accepted", () => {
    assert.deepEqual(Array.from(GRID_SIZES), [3, 4, 5, 6, 7]);
    for (const grid of GRID_SIZES) {
        for (const level of [1, 10, 50, 200, 999]) {
            const c = levelConfig(level, grid, "easy");
            assert.equal(c.grid, grid);
            assert.equal(c.total, grid * grid);
        }
    }
    assert.equal(levelConfig(1, 2, "easy").grid, 3);
    assert.equal(levelConfig(1, 8, "easy").grid, 3);
});

test("target share falls with level (more distractors per target) and stays inside the board", () => {
    for (const grid of GRID_SIZES) {
        for (const pace of paces) {
            let last = Infinity;
            for (let level = 1; level <= 500; level++) {
                const c = levelConfig(level, grid, pace);
                assert.ok(c.targetCount >= 1);
                assert.ok(c.targetCount <= c.total - 2);
                assert.ok(
                    c.targetCount <= last,
                    `target share rose at ${grid}/${pace}/L${level}`,
                );
                assert.ok(c.targetMin >= 1);
                assert.ok(c.targetMin <= c.targetCount);
                assert.ok(c.targetCount <= c.targetMax);
                assert.ok(c.targetMax <= c.total - 2);
                assert.ok(c.targetMin <= c.targetMax);
                last = c.targetCount;
            }
        }
    }
});

test("every difficulty lever is monotone in the harder direction", () => {
    for (const grid of GRID_SIZES) {
        for (const pace of paces) {
            const p = DIFFICULTIES[pace];
            let prev = levelConfig(1, grid, pace);
            assert.equal(prev.nearMiss, 0);
            assert.equal(prev.twin, 0);
            assert.equal(prev.reshuffleEvery, 0);
            for (let level = 2; level <= 1000; level++) {
                const c = levelConfig(level, grid, pace);
                assert.ok(c.shapes >= prev.shapes);
                assert.ok(c.colors >= prev.colors);
                assert.ok(c.nearMiss >= prev.nearMiss - 1e-9);
                assert.ok(c.twin >= prev.twin - 1e-9);
                assert.ok(c.clusterRate >= prev.clusterRate - 1e-9);
                assert.ok(c.twin <= c.nearMiss + 1e-9);
                assert.ok(c.targetCount <= prev.targetCount);
                assert.ok(c.targetMin <= prev.targetMin);
                assert.ok(c.targetMax <= prev.targetMax);
                assert.ok(c.slack <= prev.slack + 1e-9);
                assert.ok(c.carryFrac <= prev.carryFrac + 1e-9);
                assert.ok(c.shapes <= 7 && c.colors <= 7);
                assert.ok(c.nearMiss <= p.maxAmbiguity + 1e-9);
                assert.ok(c.twin <= p.maxTwin + 1e-9);
                if (c.reshuffleOnWrong) {
                    assert.equal(pace, "extraHard");
                    assert.equal(c.reshuffleEvery, 1);
                }
                if (prev.reshuffleEvery > 0) {
                    assert.ok(
                        c.reshuffleEvery > 0 &&
                            c.reshuffleEvery <= prev.reshuffleEvery,
                    );
                } else if (c.reshuffleEvery > 0) {
                    assert.ok(c.reshuffleEvery >= 2);
                }
                prev = c;
            }
        }
    }
});

test("every base-ladder level changes a visible number; tail is strictly monotone", () => {
    const sig = (c) =>
        [
            c.shapes,
            c.colors,
            c.targetCount,
            c.targetMin,
            c.targetMax,
            c.nearMiss.toFixed(2),
            c.twin.toFixed(2),
            c.clusterRate.toFixed(2),
            c.secondsPerTarget.toFixed(2),
            c.reshuffleEvery,
            c.reshuffleOnWrong ? 1 : 0,
            c.bonusCap.toFixed(1),
            roundBudget(c, c.targetCount, 0).toFixed(1),
        ].join("/");
    for (const grid of GRID_SIZES) {
        for (const pace of paces) {
            let baseEnd = 1;
            for (let level = 2; level <= 400; level++) {
                const c = levelConfig(level, grid, pace);
                if (c.tail === 0) {
                    baseEnd = level;
                    assert.notEqual(
                        sig(c),
                        sig(levelConfig(level - 1, grid, pace)),
                        `flat base level ${grid}/${pace}/L${level}`,
                    );
                }
            }
            assert.ok(
                baseEnd >= 30,
                `base ladder too short at ${grid}/${pace}: ${baseEnd}`,
            );
            for (let level = baseEnd + 2; level <= baseEnd + 60; level++) {
                const c = levelConfig(level, grid, pace);
                assert.ok(c.tail >= 1);
                assert.ok(c.slack <= levelConfig(level - 1, grid, pace).slack);
            }
        }
    }
});

test("work-model budget and proportional carry", () => {
    const c = levelConfig(1, 7, "easy");
    const expectedBase = Math.max(
        c.minTime,
        rawWorkload(c.total, c.targetCount, c.reshuffleEvery) * c.slack,
    );
    assert.ok(
        Math.abs(
            roundBudget(c, c.targetCount, 0) -
                Math.round(expectedBase * 10) / 10,
        ) < 1e-9,
    );
    assert.ok(roundBudget(c, c.targetCount, 0) > 0);

    // Carry is capped by the proportional bonusCap and clamped to it.
    const carried = roundBudget(c, c.targetCount, 999);
    const capped = roundBudget(c, c.targetCount, c.bonusCap);
    assert.equal(carried, capped);

    // Bigger boards get a bigger carry cap (proportional, not fixed 2s).
    const midBar = levelConfig(10, 7, "easy");
    const midSmall = levelConfig(10, 3, "easy");
    assert.ok(midBar.bonusCap > midSmall.bonusCap);
    assert.ok(levelConfig(1, 7, "easy").bonusCap > 0.5);

    // Portion of the base clock, not a fixed number.
    const base = roundBudget(midBar, midBar.targetCount, 0);
    const frac = midBar.bonusCap / base;
    assert.ok(frac > 0 && frac <= 0.17);
});

test("reshuffle floor per preset: easy 4, medium 3, hard 2, extra hard 1 (+wrong)", () => {
    const expected = { easy: 4, medium: 3, hard: 2, extraHard: 1 };
    const extra = levelConfig(300, 7, "extraHard");
    assert.equal(extra.reshuffleEvery, expected.extraHard);
    assert.equal(extra.reshuffleOnWrong, true);
    for (const pace of paces) {
        const late = levelConfig(300, 7, pace);
        assert.equal(late.reshuffleEvery, expected[pace]);
        assert.equal(late.reshuffleOnWrong, pace === "extraHard");
        if (pace !== "extraHard") {
            assert.equal(levelConfig(30, 7, pace).reshuffleOnWrong, false);
        }
    }
    // Each preset never goes tighter than its floor.
    for (const grid of GRID_SIZES) {
        for (const pace of paces) {
            for (let level = 1; level <= 300; level++) {
                const c = levelConfig(level, grid, pace);
                if (c.reshuffleEvery > 0) {
                    assert.ok(c.reshuffleEvery >= expected[pace]);
                }
            }
        }
    }
    assert.ok(!levelConfig(10, 7, "extraHard").reshuffleOnWrong);
});

test("decoy clusters are one-feature wrong families and the sampler honours them", () => {
    const target = { shape: SHAPES[2], color: COLORS[3] };
    const rand = lcg(41);
    for (let i = 0; i < 200; i++) {
        const cluster = makeDecoyCluster(target, SHAPES, COLORS, rand);
        const sameColor = cluster.color.name === target.color.name;
        const sameShape = cluster.shape.name === target.shape.name;
        assert.notEqual(sameColor, sameShape, "cluster shares exactly one feature");
        assert.ok(
            !(sameColor && sameShape),
            "cluster must never be the target",
        );
    }
    const cluster = { color: COLORS[1], shape: SHAPES[5] };
    for (let i = 0; i < 50; i++) {
        const tile = pickColorDistractor(
            { twin: 0, nearMiss: 0, clusterRate: 1 },
            target,
            SHAPES,
            COLORS,
            rand,
            cluster,
        );
        assert.equal(tile.color.name, cluster.color.name);
        assert.equal(tile.shape.name, cluster.shape.name);
        const shapeTile = pickShapeDistractor(
            { twin: 0, nearMiss: 0, clusterRate: 1 },
            target,
            SHAPES,
            COLORS,
            rand,
            cluster,
        );
        assert.equal(shapeTile.shape.name, cluster.shape.name);
        const shapeCluster = makeShapeCluster(target, SHAPES, COLORS, rand);
        assert.notEqual(shapeCluster.shape.name, target.shape.name);
    }
});

test("cluster rate climbs on the ladder", () => {
    assert.equal(levelConfig(1, 7, "easy").clusterRate, 0);
    const lateEasy = levelConfig(120, 7, "easy");
    const lateExtra = levelConfig(120, 7, "extraHard");
    assert.ok(Math.abs(lateEasy.clusterRate - 0.35) < 1e-9);
    assert.ok(Math.abs(lateExtra.clusterRate - 0.35) < 1e-9);
    let prev = 0;
    for (const level of [1, 10, 20, 30, 60, 120]) {
        const c = levelConfig(level, 7, "hard");
        assert.ok(c.clusterRate >= prev);
        assert.ok(c.clusterRate <= 0.35 + 1e-9);
        prev = c.clusterRate;
    }
});

test("reshuffle chance is probabilistic and scales down on small boards/levels", () => {
    assert.equal(levelConfig(1, 7, "extraHard").reshuffleChance, 0);
    const late7 = levelConfig(100, 7, "extraHard");
    assert.equal(late7.reshuffleChance, 1);
    assert.equal(rollReshuffle(late7, () => 0.999999), true);

    const late3 = levelConfig(100, 3, "extraHard");
    assert.ok(late3.reshuffleChance > 0 && late3.reshuffleChance < 0.5);
    assert.equal(rollReshuffle(late3, () => 0.999999), false);
    assert.equal(rollReshuffle(late3, () => 0), true);

    // Same level/preset: chance never decreases as the board grows.
    for (const pace of paces) {
        let prev = 0;
        for (const grid of GRID_SIZES) {
            const c = levelConfig(100, grid, pace);
            assert.ok(c.reshuffleChance > 0);
            assert.ok(c.reshuffleChance >= prev - 1e-9);
            assert.ok(c.reshuffleChance <= 1);
            prev = c.reshuffleChance;
        }
    }
    // Smaller grid => smaller chance for the same preset.
    assert.ok(
        levelConfig(100, 3, "easy").reshuffleChance <
            levelConfig(100, 7, "easy").reshuffleChance,
    );
    // Earlier level => smaller chance on the same board.
    assert.ok(
        levelConfig(20, 7, "hard").reshuffleChance <
            levelConfig(60, 7, "hard").reshuffleChance,
    );
});

test("shuffle beat shortens with level and separates presets", () => {
    for (const grid of GRID_SIZES) {
        for (const pace of paces) {
            const p = DIFFICULTIES[pace];
            let prev = Infinity;
            for (const level of [1, 5, 15, 30, 60, 120, 300]) {
                const c = levelConfig(level, grid, pace);
                assert.ok(c.shuffleDuration <= prev, "beat grew with level");
                assert.ok(c.shuffleDuration >= p.shuffleFloor - 1);
                assert.ok(c.shuffleDuration <= p.shuffleStart);
                prev = c.shuffleDuration;
            }
        }
    }
    assert.ok(levelConfig(1, 7, "easy").shuffleDuration > levelConfig(1, 7, "extraHard").shuffleDuration);
    assert.ok(levelConfig(120, 7, "easy").shuffleDuration > levelConfig(120, 7, "extraHard").shuffleDuration);
    assert.ok(levelConfig(1, 7, "hard").shuffleDuration > levelConfig(120, 7, "hard").shuffleDuration);
});

test("presets differ on more than one real axis", () => {
    const l1 = paces.map((pace) => levelConfig(1, 7, pace));
    const targets = new Set(l1.map((c) => c.targetCount));
    assert.ok(targets.size >= 3, "L1 target share should differ by preset");
    const budgets = l1.map((c) => roundBudget(c, c.targetCount, 0));
    assert.ok(budgets[0] > budgets[1] && budgets[1] > budgets[2] && budgets[2] > budgets[3]);

    const late = paces.map((pace) => levelConfig(120, 7, pace));
    assert.ok(late[3].twin > late[0].twin);
    assert.ok(late[3].nearMiss > late[0].nearMiss);
    assert.ok(late[3].targetCount <= late[0].targetCount);

    // Same preset, different grid: clock scales with board work.
    assert.ok(
        roundBudget(levelConfig(1, 7, "hard"), levelConfig(1, 7, "hard").targetCount, 0) >
            roundBudget(levelConfig(1, 3, "hard"), levelConfig(1, 3, "hard").targetCount, 0),
    );
});

test("target count is drawn randomly from the config range", () => {
    const c = levelConfig(100, 7, "extraHard");
    assert.ok(c.targetMin < c.targetMax, "range should allow variation");
    const lo = pickTargetCount(c, 0, () => 0);
    const hi = pickTargetCount(c, 0, () => 0.999999);
    assert.equal(lo, c.targetMin);
    assert.equal(hi, c.targetMax);
    const seen = new Set();
    for (let i = 0; i < 400; i++) {
        const n = pickTargetCount(c, 0, Math.random);
        assert.ok(n >= c.targetMin && n <= c.targetMax);
        assert.equal(Math.floor(n), n);
        seen.add(n);
    }
    assert.ok(seen.size >= 3, "draws should vary across rounds");

    // min floor is 1 even with the Flow ease bias on a small board.
    const small = levelConfig(1, 3, "easy");
    assert.equal(small.targetMin, 1);
    for (let i = 0; i < 200; i++) {
        const n = pickTargetCount(small, -1, Math.random);
        assert.ok(n >= 1 && n <= small.targetMax);
    }
    // bias shifts the range and stays clamped.
    assert.equal(pickTargetCount(c, 2, () => 0), Math.min(c.total - 2, c.targetMin + 2));
    assert.ok(pickTargetCount(c, 50, () => 0.999999) <= c.total - 2);
});

test("near-symbol tables cover every base symbol and stay distinct", () => {
    for (const shape of SHAPES) {
        const near = NEAR_SHAPES[shape.name];
        assert.ok(near, `near shape for ${shape.name}`);
        assert.notEqual(near.name, shape.name);
        assert.notEqual(near.svg, shape.svg);
        assert.ok(near.nameTa);
    }
    for (const color of COLORS) {
        const names = COLOR_NEIGHBORS[color.name];
        assert.ok(Array.isArray(names) && names.length >= 2);
        for (const name of names) {
            assert.notEqual(name, color.name);
            assert.ok(
                COLORS.some((c) => c.name === name),
                `neighbor ${name} exists in COLORS`,
            );
        }
        assert.ok(nearColorOptions(color).length >= 2);
    }
});

test("near-twin rate starts at zero, rises, and separates presets", () => {
    for (const grid of GRID_SIZES) {
        for (const pace of paces) {
            assert.equal(levelConfig(1, grid, pace).twin, 0);
            assert.equal(levelConfig(1, grid, pace).nearMiss, 0);
            let prev = 0;
            for (const level of [2, 10, 20, 50, 100, 300]) {
                const c = levelConfig(level, grid, pace);
                assert.ok(c.twin >= prev);
                assert.ok(c.twin <= c.nearMiss + 1e-9);
                prev = c.twin;
            }
        }
    }
    const easy = levelConfig(300, 5, "easy");
    const extra = levelConfig(300, 5, "extraHard");
    assert.ok(extra.twin > easy.twin);
    assert.ok(extra.twin > 0.25 && easy.twin < 0.2);
});

test("colour distractor sampler never returns the target and honours near twins", () => {
    for (const shape of SHAPES) {
        for (const color of COLORS) {
            const target = { shape, color };
            const isNearTwin = (tile) =>
                (tile.color.name === color.name &&
                    tile.shape.name === NEAR_SHAPES[shape.name].name) ||
                (tile.shape.name === shape.name &&
                    COLOR_NEIGHBORS[color.name].includes(tile.color.name));
            const rand = lcg(17);
            for (let i = 0; i < 60; i++) {
                const tile = pickColorDistractor(
                    { twin: 1, nearMiss: 1 },
                    target,
                    SHAPES,
                    COLORS,
                    rand,
                );
                assert.ok(
                    isNearTwin(tile),
                    `expected near twin, got ${tile.color.name} ${tile.shape.name}`,
                );
            }
        }
    }

    const target = { shape: SHAPES[1], color: COLORS[2] };
    const rand = lcg(23);
    for (let i = 0; i < 300; i++) {
        const shared = pickColorDistractor(
            { twin: 0, nearMiss: 1 },
            target,
            SHAPES,
            COLORS,
            rand,
        );
        const sameColor = shared.color.name === target.color.name;
        const sameShape = shared.shape.name === target.shape.name;
        assert.notEqual(sameColor, sameShape, "exactly one feature shared");

        const clear = pickColorDistractor(
            { twin: 0, nearMiss: 0 },
            target,
            SHAPES,
            COLORS,
            rand,
        );
        assert.ok(
            !(
                clear.color.name === target.color.name &&
                clear.shape.name === target.shape.name
            ),
            "clear distractor must not be the target",
        );
    }
});

test("shape-only distractor sampler uses near twins and never the target shape", () => {
    for (const shape of SHAPES) {
        const target = { shape, color: COLORS[0] };
        const rand = lcg(31);
        for (let i = 0; i < 80; i++) {
            const twinTile = pickShapeDistractor(
                { twin: 1, nearMiss: 0 },
                target,
                SHAPES,
                COLORS,
                rand,
            );
            assert.equal(twinTile.shape.name, NEAR_SHAPES[shape.name].name);

            const clearTile = pickShapeDistractor(
                { twin: 0, nearMiss: 0 },
                target,
                SHAPES,
                COLORS,
                rand,
            );
            assert.notEqual(clearTile.shape.name, shape.name);
        }
    }
});
