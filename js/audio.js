
            let audioCtx = null;
            function playTone(freq, duration = 0.04, type = "sine") {
                if (!state.soundOn) return;
                try {
                    if (!audioCtx)
                        audioCtx = new (
                            window.AudioContext || window.webkitAudioContext
                        )();
                    const ctx = audioCtx;
                    const now = ctx.currentTime;
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = type;
                    osc.frequency.value = freq;
                    gain.gain.setValueAtTime(0.001, now);
                    gain.gain.exponentialRampToValueAtTime(0.04, now + 0.01);
                    gain.gain.exponentialRampToValueAtTime(
                        0.001,
                        now + duration,
                    );
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(now);
                    osc.stop(now + duration + 0.01);
                } catch (_) {
                    // Web Audio failures are swallowed here, so the global err
                    // channel never sees a class for them. Report the app
                    // cause once per page load (sound is optional and may be
                    // retried on every tap, so do not flood the 60-event budget).
                    if (!state._audioFailSent && typeof window.insights === "function") {
                        state._audioFailSent = true;
                        window.insights("calm:audio_failed", "playback");
                    }
                }
            }

            // Gentle haptics follow the Sound toggle so they stay optional.
            function haptic(ms = 8) {
                if (!state.soundOn) return;
                try {
                    if (navigator.vibrate) navigator.vibrate(ms);
                } catch (_) {}
            }

            function toggleSound() {
                state.soundOn = !state.soundOn;
                els.soundBtn.setAttribute(
                    "aria-pressed",
                    String(state.soundOn),
                );
                // Behaviour switch: no data-e on this button, so clk never
                // carries it. One event per flip, value is the resulting state.
                if (typeof window.insights === "function")
                    window.insights("calm:sound_toggle", state.soundOn ? "on" : "off");
            }
