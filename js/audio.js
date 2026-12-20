            // Sound and haptics.
            //
            // One AudioContext, one master gain into a compressor, and a
            // table of named events. Each event is a short mono AAC sample in
            // assets/sfx/ (built by scripts/build-sfx.py), decoded once into
            // an AudioBuffer. The table also owns relative loudness, the
            // retrigger gap and the haptic pattern, so a call site names the
            // moment, never a frequency.
            //
            // Platform rules this follows:
            // - a context created outside a gesture starts suspended, and iOS
            //   only honours resume() called synchronously inside pointerup /
            //   keydown, so init.js arms sfxUnlock() on those and every play
            //   path resumes as well;
            // - decodeAudioData works while the context is suspended, so all
            //   samples are fetched and decoded as soon as the context exists;
            // - voices are capped and each event has a retrigger gap, so fast
            //   tapping cannot pile up;
            // - haptics ride along with an event. navigator.vibrate is
            //   Chromium-only (no iOS), needs a user gesture and is ignored
            //   while the page is hidden, so it is a best-effort bonus.

            const SFX_TABLE = {
                "ui.tap": {
                    file: "ui-tap",
                    gain: 0.21,
                    gap: 45,
                    vibe: 8,
                    fallback: [523, 30, "sine"],
                },
                "pick.reroll": {
                    file: "pick-reroll",
                    gain: 0.29,
                    gap: 250,
                    vibe: [8, 24, 8],
                    fallback: [494, 40, "sine"],
                },
                // Progressive picks: one sample each, stepped by playbackRate
                // (see SELECT_STEPS) so the control's value is audible.
                "select.grid": {
                    file: "select-grid",
                    gain: 0.18,
                    gap: 60,
                    vibe: 6,
                    fallback: [659, 30, "sine"],
                },
                "select.difficulty": {
                    file: "select-difficulty",
                    gain: 0.20,
                    gap: 80,
                    vibe: [8, 20, 8],
                    fallback: [494, 40, "sine"],
                },
                "game.good": {
                    file: "game-good",
                    gain: 0.28,
                    gap: 35,
                    vibe: 8,
                    fallback: [659, 30, "sine"],
                },
                "game.wrong": {
                    file: "game-wrong",
                    gain: 0.50,
                    gap: 60,
                    vibe: [14, 40, 20],
                    fallback: [440, 60, "sine"],
                },
                "round.clear": {
                    file: "round-clear",
                    gain: 0.50,
                    gap: 300,
                    duck: 0.12,
                    vibe: [12, 60, 12, 60, 20],
                    fallback: [784, 80, "sine"],
                },
                "round.next": {
                    file: "round-next",
                    gain: 0.37,
                    gap: 200,
                    duck: 0.1,
                    vibe: [10, 50, 16],
                    fallback: [494, 60, "sine"],
                },
                "session.start": {
                    file: "session-start",
                    gain: 0.50,
                    gap: 400,
                    duck: 0.12,
                    vibe: [16, 60, 16],
                    fallback: [330, 90, "sine"],
                },
                "session.end": {
                    file: "session-end",
                    gain: 0.68,
                    gap: 500,
                    duck: 0.16,
                    vibe: [20, 80, 20, 80, 30],
                    fallback: [440, 120, "sine"],
                },
                "timer.warn": {
                    file: "timer-warn",
                    gain: 0.28,
                    gap: 400,
                    vibe: 0,
                    fallback: [523, 30, "sine"],
                },
                "pause": {
                    file: "pause",
                    gain: 0.53,
                    gap: 150,
                    duck: 0.09,
                    vibe: 14,
                    fallback: [330, 60, "sine"],
                },
                "resume": {
                    file: "resume",
                    gain: 0.34,
                    gap: 150,
                    vibe: 6,
                    fallback: [659, 50, "sine"],
                },
                "flow.ping": {
                    file: "flow-ping",
                    gain: 0.27,
                    gap: 1500,
                    vibe: [8, 30, 14],
                    fallback: [1318, 30, "sine"],
                },
            };

            // Playback-rate and gain steps for the progressive select cues,
            // both in E major pentatonic. Grid climbs E5..C#6 (brighter and
            // shorter); difficulty sinks B4..E4 (darker, longer, heavier).
            // The gain leans are gentle so the steps stay calm.
            const SELECT_STEPS = {
                grid: {
                    rates: [1.0, 1.122, 1.26, 1.498, 1.682],
                    gains: [1.0, 1.04, 1.08, 1.12, 1.16],
                },
                difficulty: {
                    rates: [1.0, 0.749, 0.63, 0.561],
                    gains: [1.0, 1.06, 1.12, 1.18],
                },
            };

            function playSelect(kind, index) {
                const steps = SELECT_STEPS[kind];
                if (!steps) return;
                const i = Math.max(
                    0,
                    Math.min(steps.rates.length - 1, Number(index) || 0),
                );
                playSfx("select." + kind, {
                    rate: steps.rates[i],
                    gain: steps.gains[i],
                });
            }

            const SFX_MASTER = 0.55;
            const SFX_MAX_VOICES = 10;

            let audioCtx = null;
            let sfxMaster = null;
            let sfxPreloadStarted = false;
            const sfxBuffers = Object.create(null);
            const sfxLoading = Object.create(null);
            const sfxLastAt = Object.create(null);
            const sfxVoices = [];

            function reportAudioFailure(reason) {
                // Sound is optional and may be retried on every tap, so the
                // failure class is reported once per page load.
                if (state._audioFailSent) return;
                state._audioFailSent = true;
                if (typeof window.insights === "function")
                    window.insights("calm:audio_failed", reason);
            }

            function sfxEnsureContext() {
                if (audioCtx) return audioCtx;
                try {
                    const Ctx =
                        window.AudioContext || window.webkitAudioContext;
                    if (!Ctx) return null;
                    try {
                        audioCtx = new Ctx({ latencyHint: "interactive" });
                    } catch (_) {
                        audioCtx = new Ctx();
                    }
                    const master = audioCtx.createGain();
                    master.gain.value = SFX_MASTER;
                    // Overlapping one-shots are kept off the ceiling so the
                    // rolled-off tails never clip.
                    if (audioCtx.createDynamicsCompressor) {
                        const comp = audioCtx.createDynamicsCompressor();
                        comp.threshold.value = -18;
                        comp.knee.value = 18;
                        comp.ratio.value = 6;
                        comp.attack.value = 0.003;
                        comp.release.value = 0.2;
                        master.connect(comp);
                        comp.connect(audioCtx.destination);
                    } else {
                        master.connect(audioCtx.destination);
                    }
                    sfxMaster = master;
                } catch (_) {
                    reportAudioFailure("context");
                    return null;
                }
                return audioCtx;
            }

            function sfxLoad(name) {
                if (sfxBuffers[name] || sfxLoading[name]) return;
                const def = SFX_TABLE[name];
                const ctx = sfxEnsureContext();
                if (!def || !ctx || typeof fetch !== "function") return;
                sfxLoading[name] = true;
                fetch("assets/sfx/" + def.file + ".m4a")
                    .then((res) => {
                        if (!res.ok) throw new Error("http " + res.status);
                        return res.arrayBuffer();
                    })
                    .then((data) => ctx.decodeAudioData(data))
                    .then((buffer) => {
                        sfxBuffers[name] = buffer;
                    })
                    .catch(() => {
                        reportAudioFailure("decode");
                    })
                    .then(() => {
                        delete sfxLoading[name];
                    });
            }

            function sfxPreload() {
                if (sfxPreloadStarted) return;
                sfxPreloadStarted = true;
                Object.keys(SFX_TABLE).forEach(sfxLoad);
            }

            // Called from real gestures (pointerdown/up, keydown): creates the
            // context inside the gesture, starts decoding and resumes. Kept
            // armed for the life of the page because Safari can move a live
            // context to interrupted after backgrounding.
            function sfxUnlock() {
                const ctx = sfxEnsureContext();
                if (!ctx) return;
                sfxPreload();
                if (ctx.state !== "running" && typeof ctx.resume === "function") {
                    const p = ctx.resume();
                    if (p && p.catch) p.catch(() => {});
                }
            }

            function sfxSuspend() {
                if (!audioCtx || audioCtx.state !== "running") return;
                try {
                    const p = audioCtx.suspend();
                    if (p && p.catch) p.catch(() => {});
                } catch (_) {}
            }

            function haptic(pattern) {
                if (!state.soundOn || !pattern) return;
                if (typeof navigator === "undefined" || !navigator.vibrate)
                    return;
                if (document.hidden) return;
                try {
                    navigator.vibrate(pattern);
                } catch (_) {}
            }

            // Synth fallback for a sample that is not decoded yet or failed:
            // a short tone keeps the event audible instead of going silent.
            function sfxFallback(def, gain) {
                if (!audioCtx || !sfxMaster) return;
                try {
                    const now = audioCtx.currentTime;
                    const ms = def.fallback[1];
                    const osc = audioCtx.createOscillator();
                    const g = audioCtx.createGain();
                    osc.type = def.fallback[2];
                    osc.frequency.value = def.fallback[0];
                    g.gain.setValueAtTime(0.0001, now);
                    g.gain.exponentialRampToValueAtTime(
                        Math.max(0.0002, 0.09 * gain),
                        now + 0.012,
                    );
                    g.gain.exponentialRampToValueAtTime(
                        0.0001,
                        now + ms / 1000,
                    );
                    osc.connect(g);
                    g.connect(sfxMaster);
                    osc.start(now);
                    osc.stop(now + ms / 1000 + 0.02);
                } catch (_) {
                    reportAudioFailure("fallback");
                }
            }

            function playSfx(name, opts) {
                if (!state.soundOn) return;
                const def = SFX_TABLE[name];
                if (!def) return;
                if (def.vibe) haptic(def.vibe);
                const ctx = sfxEnsureContext();
                if (!ctx) return;
                if (ctx.state !== "running" && typeof ctx.resume === "function") {
                    const p = ctx.resume();
                    if (p && p.catch) p.catch(() => {});
                }
                const now = ctx.currentTime;
                const gap = (def.gap || 40) / 1000;
                const last =
                    sfxLastAt[name] === undefined ? -10 : sfxLastAt[name];
                if (now - last < gap) return;
                sfxLastAt[name] = now;
                const buffer = sfxBuffers[name];
                if (!buffer) {
                    sfxLoad(name);
                    sfxFallback(def, def.gain);
                    return;
                }
                if (sfxVoices.length >= SFX_MAX_VOICES) return;
                try {
                    const src = ctx.createBufferSource();
                    src.buffer = buffer;
                    if (opts && opts.rate) src.playbackRate.value = opts.rate;
                    const g = ctx.createGain();
                    const level = def.gain * (opts && opts.gain ? opts.gain : 1);
                    g.gain.value = level;
                    src.connect(g);
                    g.connect(sfxMaster);
                    const voice = { src, gain: g, level };
                    sfxVoices.push(voice);
                    src.onended = () => {
                        const i = sfxVoices.indexOf(voice);
                        if (i >= 0) sfxVoices.splice(i, 1);
                    };
                    // A cue marked `duck` fades anything already ringing
                    // (a previous tap, the last level's tail) so two cues
                    // cross-fade instead of stacking.
                    if (def.duck) duckVoices(voice, def.duck);
                    const delay = Math.max(0, (opts && opts.delay) || 0);
                    src.start(now + 0.005 + delay);
                } catch (_) {
                    reportAudioFailure("playback");
                }
            }

            // Fades every voice except `keep` to silence over `seconds` so a
            // new cue takes over the mix cleanly.
            function duckVoices(keep, seconds) {
                if (!audioCtx) return;
                const now = audioCtx.currentTime;
                const span = Math.max(0.03, Number(seconds) || 0.12);
                for (const voice of sfxVoices) {
                    if (voice === keep) continue;
                    try {
                        const param = voice.gain.gain;
                        if (param.cancelScheduledValues)
                            param.cancelScheduledValues(now);
                        if (param.setValueAtTime)
                            param.setValueAtTime(voice.level, now);
                        if (param.linearRampToValueAtTime)
                            param.linearRampToValueAtTime(0.0001, now + span);
                    } catch (_) {}
                }
            }

            function syncSoundButton() {
                els.soundBtn?.setAttribute(
                    "aria-pressed",
                    String(state.soundOn),
                );
            }

            function toggleSound() {
                state.soundOn = !state.soundOn;
                syncSoundButton();
                savePrefs();
                if (state.soundOn) {
                    sfxUnlock();
                    playSfx("ui.tap");
                }
                // Behaviour switch: no data-e on this button, so clk never
                // carries it. One event per flip, value is the resulting state.
                if (typeof window.insights === "function")
                    window.insights(
                        "calm:sound_toggle",
                        state.soundOn ? "on" : "off",
                    );
            }
