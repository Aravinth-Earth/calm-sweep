import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);

function loadStatsModule(initial) {
    const store = new Map();
    if (initial) store.set("calmSweepStats.v1", JSON.stringify(initial));
    const sandbox = {
        JSON,
        Math,
        Number,
        String,
        Array,
        Object,
        Date,
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        els: {},
        state: { difficulty: "easy", grid: 3, mode: "color" },
        window: {},
        getLang: () => ({}),
        hasNumber: (v) =>
            v !== null &&
            v !== undefined &&
            v !== "" &&
            Number.isFinite(Number(v)),
        document: {},
    };
    vm.createContext(sandbox);
    vm.runInContext(
        readFileSync(new URL("js/data.js", root), "utf8"),
        sandbox,
        { filename: "js/data.js" },
    );
    vm.runInContext(
        readFileSync(new URL("js/stats.js", root), "utf8"),
        sandbox,
        { filename: "js/stats.js" },
    );
    return {
        sandbox,
        store,
        stats: () => JSON.parse(store.get("calmSweepStats.v1")),
        save: (session) =>
            vm.runInContext(
                `saveStats(${JSON.stringify(session)})`,
                sandbox,
            ),
    };
}

function session(overrides) {
    return {
        score: 10,
        hits: 4,
        wrong: 0,
        roundsCleared: 2,
        roundReached: 3,
        format: "classic",
        mode: "color",
        outcome: "ended",
        elapsedSeconds: 20,
        timeSavedSeconds: 1,
        maxRoundWrong: 0,
        bestFlowStreak: 1,
        ...overrides,
    };
}

test("sessions and levels are counted separately with sound on and muted", () => {
    const m = loadStatsModule(null);
    m.save(session({ sound: true }));
    let s = m.stats();
    assert.equal(s.soundOnPlays, 1);
    assert.equal(s.soundOnLevels, 2);
    assert.equal(s.soundOffPlays, 0);
    assert.equal(s.soundOffLevels, 0);
    assert.equal(s.sessions[0].soundOn, true);

    m.save(session({ sound: false, roundsCleared: 5 }));
    s = m.stats();
    assert.equal(s.soundOnPlays, 1);
    assert.equal(s.soundOnLevels, 2);
    assert.equal(s.soundOffPlays, 1);
    assert.equal(s.soundOffLevels, 5);
    assert.equal(s.sessions[0].soundOn, false);
    assert.equal(s.sessions[1].soundOn, true);
});

test("rows saved before the sound flag existed count in neither bucket", () => {
    const m = loadStatsModule(null);
    m.save(session({}));
    const s = m.stats();
    assert.equal(s.soundOnPlays, 0);
    assert.equal(s.soundOffPlays, 0);
    assert.equal("soundOn" in s.sessions[0], false);
});

test("legacy stats without sound totals still accumulate from new sessions", () => {
    const m = loadStatsModule({
        plays: 3,
        bestScore: 40,
        sessions: [],
        byFormat: {},
    });
    m.save(session({ sound: true, roundsCleared: 1 }));
    m.save(session({ sound: false, roundsCleared: 4 }));
    const s = m.stats();
    assert.equal(s.plays, 5);
    assert.equal(s.soundOnPlays, 1);
    assert.equal(s.soundOnLevels, 1);
    assert.equal(s.soundOffPlays, 1);
    assert.equal(s.soundOffLevels, 4);
});
