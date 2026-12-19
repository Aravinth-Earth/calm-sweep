import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const ctx = vm.createContext({});
for (const file of ["js/data.js", "js/difficulty.js"]) {
    vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, {
        filename: file,
    });
}
const { levelConfig, roundBudget, GRID_SIZES, DIFFICULTIES } = vm.runInContext(
    "({ levelConfig, roundBudget, GRID_SIZES, DIFFICULTIES })",
    ctx,
);
const paces = Object.keys(DIFFICULTIES);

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

test("targets stay inside the board and never shrink with level", () => {
    for (const grid of GRID_SIZES) {
        for (const pace of paces) {
            let last = 0;
            for (let level = 1; level <= 300; level++) {
                const c = levelConfig(level, grid, pace);
                assert.ok(c.targetCount >= 2);
                assert.ok(c.targetCount <= c.total - 2);
                assert.ok(c.targetCount >= last, `shrank at ${grid}/${pace}/L${level}`);
                last = c.targetCount;
            }
        }
    }
});

test("all levers move in the harder direction and respect floors", () => {
    for (const grid of GRID_SIZES) {
        for (const pace of paces) {
            const p = DIFFICULTIES[pace];
            let prev = levelConfig(1, grid, pace);
            for (let level = 2; level <= 300; level++) {
                const c = levelConfig(level, grid, pace);
                assert.ok(c.shapes >= prev.shapes);
                assert.ok(c.colors >= prev.colors);
                assert.ok(c.nearMiss >= prev.nearMiss);
                assert.ok(c.secondsPerTarget <= prev.secondsPerTarget + 1e-9);
                assert.ok(c.bonusCap <= prev.bonusCap);
                assert.ok(c.shapes <= 7 && c.colors <= 7);
                assert.ok(c.secondsPerTarget >= p.floorSecondsPerTarget - 1e-9);
                prev = c;
            }
        }
    }
});

test("every level through 150 has a distinct applied difficulty config", () => {
    const sig = (c) =>
        [
            c.shapes,
            c.colors,
            c.targetCount,
            c.nearMiss.toFixed(3),
            roundBudget(c, c.targetCount, 0).toFixed(1),
            c.bonusCap.toFixed(1),
        ].join("/");
    for (const grid of GRID_SIZES) {
        for (const pace of paces) {
            let last = sig(levelConfig(1, grid, pace));
            for (let level = 2; level <= 150; level++) {
                const c = levelConfig(level, grid, pace);
                const s = sig(c);
                assert.notEqual(s, last, `no change at ${grid}/${pace}/L${level}`);
                last = s;
            }
        }
    }
});

test("round budget uses the cap on carried time", () => {
    const c = levelConfig(10, 5, "medium");
    const carried = roundBudget(c, c.targetCount, 999);
    const capped = roundBudget(c, c.targetCount, c.bonusCap);
    assert.equal(carried, capped);
    assert.ok(roundBudget(c, c.targetCount, 0) > 0);
});
