import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const ctx = vm.createContext({});
for (const file of ["js/data.js", "js/difficulty.js", "js/distractors.js"]) {
    vm.runInContext(
        readFileSync(new URL(file, root), "utf8"),
        ctx,
        { filename: file },
    );
}
// Minimal browser-shaped stubs for buildItems(); the generator itself is
// loaded unchanged.
vm.runInContext(
    `
    let __id = 0;
    function cryptoRandomId() {
        return "t" + ++__id;
    }
    function shuffle(a) {
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }
    function isShapeMode() {
        return state.mode === "shape";
    }
    const state = {
        grid: 3,
        mode: "color",
        difficulty: "easy",
        sessionRound: 1,
        flowStreak: 0,
        lastRoundWrong: 0,
        targetBias: 0,
        items: [],
        itemMap: new Map(),
        target: null,
        targetCount: 0,
        targetsRemaining: 0,
        levelConfig: null,
        pools: null,
    };
    `,
    ctx,
);
vm.runInContext(
    readFileSync(new URL("js/game-core.js", root), "utf8"),
    ctx,
    { filename: "js/game-core.js" },
);
const api = vm.runInContext(
    "({ buildItems, state, GRID_SIZES, DIFFICULTIES, SHAPES })",
    ctx,
);
const paces = Object.keys(api.DIFFICULTIES);
const baseShapeNames = new Set(api.SHAPES.map((shape) => shape.name));

test("buildItems boards stay valid across grids, paces, levels and modes", () => {
    for (const grid of api.GRID_SIZES) {
        for (const pace of paces) {
            for (const level of [1, 20, 100, 300]) {
                for (const mode of ["color", "shape"]) {
                    api.state.grid = grid;
                    api.state.difficulty = pace;
                    api.state.sessionRound = level;
                    api.state.mode = mode;
                    api.state.flowStreak = 0;
                    api.state.lastRoundWrong = 0;

                    for (let run = 0; run < 6; run++) {
                        api.buildItems();
                        const {
                            items,
                            target,
                            targetCount,
                            levelConfig,
                        } = api.state;
                        const label = `${grid}x${grid} ${pace} L${level} ${mode}`;

                        assert.equal(items.length, grid * grid, label);
                        assert.ok(
                            targetCount >= levelConfig.targetMin &&
                                targetCount <= levelConfig.targetMax,
                            `${label}: drawn ${targetCount} outside ${levelConfig.targetMin}-${levelConfig.targetMax}`,
                        );
                        assert.ok(targetCount >= 1 && targetCount <= grid * grid - 2, label);
                        assert.ok(
                            baseShapeNames.has(target.shape.name),
                            `target shape came from base pool at ${label}`,
                        );

                        const targets = items.filter((item) => item.isTarget);
                        assert.equal(targets.length, targetCount, label);
                        for (const item of items) {
                            assert.ok(item.id, label);
                            assert.ok(
                                item.shape &&
                                    item.shape.name &&
                                    item.shape.nameTa &&
                                    item.shape.svg,
                                `shape fields at ${label}`,
                            );
                            assert.ok(
                                item.color &&
                                    item.color.name &&
                                    item.color.nameTa &&
                                    item.color.hex,
                                `colour fields at ${label}`,
                            );
                            if (!item.isTarget) {
                                assert.ok(
                                    !(
                                        item.color.name === target.color.name &&
                                        item.shape.name ===
                                            target.shape.name
                                    ),
                                    `distractor equals target at ${label}`,
                                );
                            }
                        }
                    }
                }
            }
        }
    }
});
