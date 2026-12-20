import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const audioSrc = readFileSync(new URL("js/audio.js", root), "utf8");

function loadAudio() {
    const calls = {
        sources: [],
        oscillators: [],
        fetches: [],
        vibes: [],
        insights: [],
        resumes: 0,
        suspends: 0,
        saved: 0,
        aria: [],
    };
    let ctx = null;

    function FakeGain() {
        this.gain = {
            value: 1,
            ramps: [],
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
            cancelScheduledValues() {},
            linearRampToValueAtTime(value, when) {
                this.ramps.push([value, when]);
            },
        };
        this.connections = [];
    }
    FakeGain.prototype.connect = function (target) {
        this.connections.push(target);
    };

    function FakeCompressor() {
        this.threshold = {};
        this.knee = {};
        this.ratio = {};
        this.attack = {};
        this.release = {};
    }
    FakeCompressor.prototype.connect = function () {};

    function FakeSource() {
        this.playbackRate = { value: 1 };
        this.startedAt = null;
        this.onended = null;
        this.connectedGain = null;
    }
    FakeSource.prototype.connect = function (gain) {
        this.connectedGain = gain;
    };
    FakeSource.prototype.start = function (when) {
        this.startedAt = when;
        calls.sources.push(this);
    };

    function FakeOscillator() {
        this.type = "";
        this.frequency = { value: 0 };
        this.startedAt = null;
        calls.oscillators.push(this);
    }
    FakeOscillator.prototype.connect = function () {};
    FakeOscillator.prototype.start = function (when) {
        this.startedAt = when;
    };
    FakeOscillator.prototype.stop = function () {};

    function FakeContext(options) {
        this.options = options;
        this.state = "suspended";
        this.currentTime = 0;
        this.sampleRate = 32000;
        this.destination = {};
        ctx = this;
    }
    FakeContext.prototype.createGain = function () {
        return new FakeGain();
    };
    FakeContext.prototype.createDynamicsCompressor = function () {
        return new FakeCompressor();
    };
    FakeContext.prototype.createBufferSource = function () {
        return new FakeSource();
    };
    FakeContext.prototype.createOscillator = function () {
        return new FakeOscillator();
    };
    FakeContext.prototype.decodeAudioData = function (data) {
        return Promise.resolve({ duration: 0.2, bytes: data.byteLength });
    };
    FakeContext.prototype.resume = function () {
        calls.resumes += 1;
        this.state = "running";
        return Promise.resolve();
    };
    FakeContext.prototype.suspend = function () {
        calls.suspends += 1;
        this.state = "suspended";
        return Promise.resolve();
    };

    const sandbox = {
        state: { soundOn: true },
        els: {
            soundBtn: {
                setAttribute(name, value) {
                    calls.aria.push([name, value]);
                },
            },
        },
        window: {
            AudioContext: FakeContext,
            insights(name, value) {
                calls.insights.push([name, value]);
            },
        },
        navigator: {
            vibrate(pattern) {
                calls.vibes.push(pattern);
                return true;
            },
        },
        document: { hidden: false },
        fetch(url) {
            calls.fetches.push(url);
            return Promise.resolve({
                ok: true,
                status: 200,
                arrayBuffer: () => Promise.resolve(new ArrayBuffer(16)),
            });
        },
        savePrefs() {
            calls.saved += 1;
        },
        console,
    };
    vm.createContext(sandbox);
    vm.runInContext(audioSrc, sandbox);
    return { sandbox, calls, getCtx: () => ctx };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the SFX table is complete and every sample exists", async () => {
    const { sandbox } = loadAudio();
    const table = vm.runInContext("SFX_TABLE", sandbox);
    const names = Object.keys(table);
    assert.equal(names.length, 14);
    for (const name of names) {
        const def = table[name];
        assert.ok(def.file, `${name} has a file`);
        assert.ok(def.gain > 0 && def.gain <= 1.5, `${name} gain in range`);
        assert.ok(def.gap >= 30, `${name} has a retrigger gap`);
        assert.equal(def.fallback.length, 3, `${name} has a synth fallback`);
        const file = new URL(`assets/sfx/${def.file}.m4a`, root);
        assert.ok(existsSync(file), `${name} sample exists`);
    }
});

test("unlock creates one interactive context, preloads and resumes", async () => {
    const { sandbox, calls, getCtx } = loadAudio();
    vm.runInContext("sfxUnlock()", sandbox);
    let ctx = getCtx();
    assert.ok(ctx, "context created");
    assert.equal(ctx.options.latencyHint, "interactive");
    assert.equal(calls.resumes, 1);
    await flush();
    assert.equal(calls.fetches.length, 14);
    assert.ok(calls.fetches.every((url) => url.startsWith("assets/sfx/")));
    const buffers = vm.runInContext("Object.keys(sfxBuffers).length", sandbox);
    assert.equal(buffers, 14);
    // A second gesture reuses the context instead of creating another one.
    vm.runInContext("sfxUnlock()", sandbox);
    assert.equal(getCtx(), ctx);
    assert.equal(calls.fetches.length, 14);
});

test("playing an event uses the decoded buffer, gain and pitch step", async () => {
    const { sandbox, calls, getCtx } = loadAudio();
    vm.runInContext("sfxUnlock()", sandbox);
    await flush();
    const def = vm.runInContext("SFX_TABLE['game.good']", sandbox);
    vm.runInContext("playSfx('game.good', { rate: 1.2 })", sandbox);
    assert.equal(calls.sources.length, 1);
    const src = calls.sources[0];
    assert.ok(src.startedAt >= 0);
    assert.equal(src.playbackRate.value, 1.2);
    assert.ok(Math.abs(src.connectedGain.gain.value - def.gain) < 1e-9);
    // Haptic rides along with the event.
    assert.deepEqual(calls.vibes, [def.vibe]);
    // Retrigger inside the gap is ignored.
    vm.runInContext("playSfx('game.good')", sandbox);
    assert.equal(calls.sources.length, 1);
    // Past the gap it plays again.
    getCtx().currentTime += def.gap / 1000 + 0.01;
    vm.runInContext("playSfx('game.good')", sandbox);
    assert.equal(calls.sources.length, 2);
});

test("an undecoded sample falls back to a short synth tone", async () => {
    const { sandbox, calls } = loadAudio();
    vm.runInContext("sfxUnlock()", sandbox);
    // No flush: buffers are still loading, so the play takes the fallback.
    vm.runInContext("playSfx('game.wrong')", sandbox);
    assert.equal(calls.sources.length, 0);
    assert.equal(calls.oscillators.length, 1);
    const def = vm.runInContext("SFX_TABLE['game.wrong']", sandbox);
    assert.equal(calls.oscillators[0].frequency.value, def.fallback[0]);
});

test("sound off silences playback and haptics", async () => {
    const { sandbox, calls } = loadAudio();
    vm.runInContext("state.soundOn = false; sfxUnlock();", sandbox);
    await flush();
    vm.runInContext("playSfx('ui.tap'); haptic([10]);", sandbox);
    assert.equal(calls.sources.length, 0);
    assert.equal(calls.oscillators.length, 0);
    assert.equal(calls.vibes.length, 0);
});

test("haptics are skipped while the page is hidden and without a vibrate API", async () => {
    const { sandbox, calls } = loadAudio();
    vm.runInContext("sfxUnlock(); document.hidden = true; haptic(8);", sandbox);
    assert.equal(calls.vibes.length, 0);
    vm.runInContext("document.hidden = false; delete navigator.vibrate; haptic(8);", sandbox);
    assert.equal(calls.vibes.length, 0);
});

test("voice cap stops a pile-up of overlapping one-shots", async () => {
    const { sandbox, calls, getCtx } = loadAudio();
    vm.runInContext("sfxUnlock()", sandbox);
    await flush();
    const ctx = getCtx();
    for (let i = 0; i < 14; i += 1) {
        ctx.currentTime = 10 + i * 0.1;
        vm.runInContext("playSfx('game.good')", sandbox);
    }
    assert.equal(calls.sources.length, 10);
});

test("toggleSound flips, persists, labels the button and reports the change", async () => {
    const { sandbox, calls } = loadAudio();
    vm.runInContext("sfxUnlock(); toggleSound();", sandbox);
    assert.equal(sandbox.state.soundOn, false);
    assert.deepEqual(calls.aria.at(-1), ["aria-pressed", "false"]);
    assert.equal(calls.saved, 1);
    assert.deepEqual(calls.insights.at(-1), ["calm:sound_toggle", "off"]);
    vm.runInContext("toggleSound();", sandbox);
    assert.equal(sandbox.state.soundOn, true);
    assert.deepEqual(calls.insights.at(-1), ["calm:sound_toggle", "on"]);
});

test("suspend and unlock stop and restart the context", async () => {
    const { sandbox, calls, getCtx } = loadAudio();
    vm.runInContext("sfxUnlock();", sandbox);
    await flush();
    const ctx = getCtx();
    assert.equal(ctx.state, "running");
    vm.runInContext("sfxSuspend();", sandbox);
    assert.equal(calls.suspends, 1);
    assert.equal(ctx.state, "suspended");
    vm.runInContext("sfxUnlock();", sandbox);
    assert.equal(ctx.state, "running");
});

test("a cue marked duck fades voices that are still ringing", async () => {
    const { sandbox, calls, getCtx } = loadAudio();
    vm.runInContext("sfxUnlock()", sandbox);
    await flush();
    const ctx = getCtx();
    vm.runInContext("playSfx('game.good')", sandbox);
    const tap = calls.sources[0];
    ctx.currentTime = 0.1;
    vm.runInContext("playSfx('round.clear')", sandbox);
    assert.equal(calls.sources.length, 2);
    const clear = calls.sources[1];
    // The older voice is ramped down; the cue that ducks keeps its level.
    assert.ok(tap.connectedGain.gain.ramps.length >= 1);
    assert.equal(tap.connectedGain.gain.ramps.at(-1)[0], 0.0001);
    assert.equal(clear.connectedGain.gain.ramps.length, 0);
});

test("progressive selects step rate and loudness by value", async () => {
    const { sandbox, calls, getCtx } = loadAudio();
    vm.runInContext("sfxUnlock()", sandbox);
    await flush();
    const ctx = getCtx();
    const steps = vm.runInContext("SELECT_STEPS", sandbox);
    assert.equal(steps.grid.rates.length, 5);
    assert.equal(steps.difficulty.rates.length, 4);
    const baseGrid = vm.runInContext("SFX_TABLE['select.grid'].gain", sandbox);
    const baseDiff = vm.runInContext("SFX_TABLE['select.difficulty'].gain", sandbox);
    let t = 1;
    for (let i = 0; i < 5; i += 1) {
        ctx.currentTime = t;
        t += 0.2;
        vm.runInContext(`playSelect("grid", ${i})`, sandbox);
    }
    for (let i = 0; i < 4; i += 1) {
        ctx.currentTime = t;
        t += 0.2;
        vm.runInContext(`playSelect("difficulty", ${i})`, sandbox);
    }
    assert.equal(calls.sources.length, 9);
    const grid = calls.sources.slice(0, 5);
    for (let i = 1; i < 5; i += 1) {
        assert.ok(grid[i].playbackRate.value > grid[i - 1].playbackRate.value);
        assert.ok(grid[i].connectedGain.gain.value > grid[i - 1].connectedGain.gain.value);
    }
    const diff = calls.sources.slice(5);
    for (let i = 1; i < 4; i += 1) {
        assert.ok(diff[i].playbackRate.value < diff[i - 1].playbackRate.value);
        assert.ok(diff[i].connectedGain.gain.value > diff[i - 1].connectedGain.gain.value);
    }
    assert.ok(Math.abs(grid[0].connectedGain.gain.value - baseGrid) < 1e-9);
    assert.ok(Math.abs(diff[0].connectedGain.gain.value - baseDiff) < 1e-9);
    // Out-of-range indexes clamp instead of throwing.
    ctx.currentTime = t + 1;
    vm.runInContext('playSelect("grid", 99)', sandbox);
    assert.equal(calls.sources.length, 10);
    assert.equal(calls.sources.at(-1).playbackRate.value, steps.grid.rates.at(-1));
});
