#!/usr/bin/env python3
"""Build the game's one-shot sound samples into assets/sfx/*.m4a.

Every sound is synthesised from scratch here (no recordings, no external
assets) and encoded to mono AAC, which decodeAudioData handles in every
current browser. The mix is tuned for a calm game on a phone speaker: soft
attacks (8-30 ms), low-passed bodies, no bright transients, and a narrow
loudness range (controls -33..-32, actions -30..-29, stings -27 on the
A-weighted mean-square scale below).

Re-run after changing any parameter or target:

    python3 scripts/build-sfx.py

It re-encodes every file, measures the encoded result and rewrites the
per-event `gain` values in js/audio.js. Requires python3 + numpy and ffmpeg.
"""
import os
import re
import subprocess
import sys
import tempfile
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "sfx")
SR = 44100
BITRATE = "64k"

# --- primitives ---------------------------------------------------------


def n_of(ms):
    return int(round(SR * ms / 1000.0))


def t_of(n):
    return np.arange(n) / float(SR)


def norm(sig, peak):
    m = np.max(np.abs(sig))
    if m <= 0:
        return sig
    return sig * (peak / m)


def cosine_env(n, attack_ms, tau_ms):
    """Smooth raised-cosine attack into an exponential decay."""
    x = np.arange(n) / float(SR)
    a = np.clip(x / max(0.001, attack_ms / 1000.0), 0, 1)
    a = 0.5 - 0.5 * np.cos(np.pi * a)
    return a * np.exp(-x / (tau_ms / 1000.0))


def noise(n, seed):
    return np.random.default_rng(seed).normal(0.0, 1.0, n)


def fft_band(sig, lo, hi):
    """Zero-phase band limit with raised-cosine edges, pure numpy."""
    spectrum = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    mask = np.ones_like(freqs)
    if lo > 0:
        edge = max(20.0, lo * 0.35)
        mask *= np.clip((freqs - (lo - edge)) / (2 * edge), 0, 1)
    if hi < SR / 2:
        edge = max(40.0, hi * 0.2)
        mask *= np.clip(((hi + edge) - freqs) / (2 * edge), 0, 1)
    return np.fft.irfft(spectrum * mask, n=len(sig))


def mix(length_ms, *parts):
    """parts: (offset_ms, signal). Returns a buffer of length_ms."""
    n = n_of(length_ms)
    out = np.zeros(n)
    for offset_ms, sig in parts:
        start = n_of(offset_ms)
        if start >= n:
            continue
        end = min(n, start + len(sig))
        out[start:end] += sig[: end - start]
    return out


def fade_edges(sig, in_ms=4.0, out_ms=14.0):
    n = len(sig)
    k_in = min(n_of(in_ms), n)
    if k_in > 0:
        sig[:k_in] *= np.linspace(0, 1, k_in) ** 2
    k_out = min(n_of(out_ms), n)
    if k_out > 0:
        sig[n - k_out :] *= np.linspace(1, 0, k_out) ** 2
    return sig


# --- timbres (calm family) ----------------------------------------------


def felt_note(freq, ms, tau_ms, peak, attack_ms=10.0, index=0.45, ratio=1.5,
              lowpass=3600):
    """Soft felted note: a sine with a small, gently decaying FM warmth and
    a slow attack. No click: the first audible sample is a ramp, not a
    transient."""
    n = n_of(ms)
    x = t_of(n)
    env = cosine_env(n, attack_ms, tau_ms)
    mod = np.sin(2 * np.pi * freq * ratio * x) * index * np.exp(
        -x / (tau_ms / 1000.0)
    )
    body = np.sin(2 * np.pi * freq * x + mod)
    body += 0.1 * np.sin(2 * np.pi * freq * 2.0 * x + 0.4) * np.exp(
        -x / (tau_ms * 0.6 / 1000.0)
    )
    return norm(fft_band(body * env, 60, lowpass), peak)


def soft_hum(f0, f1, ms, tau_ms, peak, attack_ms=18.0, lowpass=2300):
    """Slow sine glide with a rounded attack: a warm 'mm', not a knock."""
    n = n_of(ms)
    x = t_of(n)
    k = np.clip(x / (ms / 1000.0), 0, 1)
    f = f0 * (f1 / f0) ** k
    phase = 2 * np.pi * np.cumsum(f) / float(SR)
    body = np.sin(phase) + 0.16 * np.sin(2 * phase + 0.3)
    return norm(fft_band(body * cosine_env(n, attack_ms, tau_ms), 80, lowpass), peak)


def puff(ms, peak, band=(300, 2000), attack_ms=28.0, seed=5):
    """Soft band-limited breath with a slow attack; no rattle bursts."""
    n = n_of(ms)
    nz = fft_band(noise(n, seed), band[0], band[1])
    return norm(nz * cosine_env(n, attack_ms, ms * 0.34), peak)


def soft_bell(freq, ms, tau_ms, peak, attack_ms=14.0,
              partials=((1.0, 1.0), (2.0, 0.16), (3.0, 0.05)), lowpass=4200):
    """Muted chime: few quiet partials, rounded attack, long tail."""
    n = n_of(ms)
    x = t_of(n)
    sig = np.zeros(n)
    for ratio, amp in partials:
        sig += amp * np.sin(2 * np.pi * freq * ratio * x + 0.4 * ratio) * np.exp(
            -x / (tau_ms / 1000.0 / (0.7 + 0.3 * ratio))
        )
    return norm(fft_band(sig * cosine_env(n, attack_ms, tau_ms * 1.1), 80, lowpass), peak)


def soft_pad(freq, ms, tau_ms, peak, attack_ms=220.0, detune_cents=0.0):
    """Warm sustained pair for the opening and closing swells."""
    n = n_of(ms)
    x = t_of(n)
    f = freq * (2.0 ** (detune_cents / 1200.0))
    sig = np.sin(2 * np.pi * freq * x) + 0.5 * np.sin(2 * np.pi * f * x + 0.6)
    return norm(fft_band(sig * cosine_env(n, attack_ms, tau_ms), 60, 3000), peak)


# --- the palette --------------------------------------------------------

# E major pentatonic: E, F#, G#, B, C#. Consonant in any order.
E4 = 329.63
GS4 = 415.30
B4 = 493.88
E5 = 659.25
FS5 = 739.99
GS5 = 830.61
B5 = 987.77
CS6 = 1108.73
E6 = 1318.51


def build():
    sounds = {}

    # Any discrete UI press: a quiet felt dot on C5.
    sounds["ui.tap"] = fade_edges(
        felt_note(523.25, 110, 52, 0.95, attack_ms=9.0, index=0.3, ratio=2.0, lowpass=3000),
        in_ms=6.0,
    )

    # Progressive picks: one sample each, stepped with playback rate and gain
    # in js/audio.js. Grid climbs E5 to C#6 (brighter, shorter); difficulty
    # sinks E5 to F#4 (darker, heavier), both softer than before.
    sounds["select.grid"] = fade_edges(
        felt_note(E5, 120, 68, 0.95, attack_ms=8.0, index=0.4, ratio=2.0, lowpass=3400),
        in_ms=6.0,
    )
    sounds["select.difficulty"] = fade_edges(
        felt_note(E5, 150, 80, 0.95, attack_ms=11.0, index=0.45, ratio=1.5, lowpass=2800),
        in_ms=8.0,
    )

    # Dice re-roll: a soft breath with two small felt dots, no rattle.
    sounds["pick.reroll"] = fade_edges(
        mix(
            230,
            (0, puff(210, 0.55, band=(600, 2200), attack_ms=40.0, seed=14)),
            (0, felt_note(B4, 100, 46, 0.55, attack_ms=12.0, index=0.3, lowpass=2800)),
            (75, felt_note(E5, 110, 50, 0.46, attack_ms=12.0, index=0.3, lowpass=3000)),
        ),
        in_ms=10.0,
    )

    # Correct tap: a soft felted bloom on E5; stepped up as the round fills.
    sounds["game.good"] = fade_edges(
        felt_note(E5, 210, 88, 0.95, attack_ms=7.0, index=0.45, ratio=2.0, lowpass=3400),
        in_ms=5.0,
    )

    # Wrong tap: a warm falling hum (A4 down to E4) over a quiet low breath.
    # Mid-frequency enough for a phone speaker, rounded enough not to sting.
    sounds["game.wrong"] = fade_edges(
        mix(
            250,
            (0, soft_hum(440.0, 329.63, 240, 95, 0.9, attack_ms=16.0, lowpass=2300)),
            (0, puff(210, 0.14, band=(180, 1100), attack_ms=34.0, seed=7)),
        ),
        in_ms=10.0,
    )

    # Level cleared: an open fifth bloom, E5 then B5, muted bells with slow
    # attacks. Two notes instead of a fanfare.
    sounds["round.clear"] = fade_edges(
        mix(
            900,
            (0, soft_bell(E5, 620, 320, 0.8, attack_ms=16.0)),
            (150, soft_bell(B5, 700, 360, 0.72, attack_ms=18.0)),
        ),
        in_ms=12.0,
        out_ms=40.0,
    )

    # Next level starts: a soft two-note lift, B4 into E5.
    sounds["round.next"] = fade_edges(
        mix(
            520,
            (0, felt_note(B4, 260, 150, 0.8, attack_ms=14.0, index=0.35)),
            (110, felt_note(E5, 360, 190, 0.85, attack_ms=14.0, index=0.35)),
        ),
        in_ms=10.0,
    )

    # Session starts: an open fifth (E4 + B4) swelling in slowly with air.
    sounds["session.start"] = fade_edges(
        mix(
            1000,
            (0, soft_pad(E4, 960, 520, 0.8, attack_ms=240.0)),
            (0, soft_pad(B4, 960, 520, 0.66, attack_ms=260.0, detune_cents=4)),
            (0, puff(900, 0.12, band=(300, 2500), attack_ms=220.0, seed=21)),
        ),
        in_ms=20.0,
    )

    # Session ends: a slow descent B4, G#4, E4 with long rounded tails.
    sounds["session.end"] = fade_edges(
        mix(
            1300,
            (0, felt_note(B4, 900, 460, 0.72, attack_ms=22.0, index=0.35)),
            (230, felt_note(GS4, 900, 480, 0.68, attack_ms=24.0, index=0.35)),
            (460, felt_note(E4, 840, 560, 0.74, attack_ms=28.0, index=0.35)),
        ),
        in_ms=16.0,
        out_ms=60.0,
    )

    # Last seconds: one very soft felt blip once per second.
    sounds["timer.warn"] = fade_edges(
        felt_note(523.25, 110, 40, 0.7, attack_ms=10.0, index=0.25, lowpass=2500),
        in_ms=8.0,
    )

    # Pause: a low, slow settling hum (E4 down to C#4).
    sounds["pause"] = fade_edges(
        soft_hum(E4, 277.18, 320, 120, 0.85, attack_ms=22.0, lowpass=2100),
        in_ms=14.0,
    )
    # Resume: a brighter two-note opening (E5 into G#5), felt not ceramic.
    sounds["resume"] = fade_edges(
        mix(
            280,
            (0, felt_note(E5, 220, 110, 0.85, attack_ms=10.0, index=0.4, lowpass=3400)),
            (70, felt_note(GS5, 230, 120, 0.8, attack_ms=12.0, index=0.4, lowpass=3400)),
        ),
        in_ms=8.0,
    )

    # Flow streak: a quiet high bell on E6 with a breath of shimmer.
    sounds["flow.ping"] = fade_edges(
        soft_bell(
            E6,
            340,
            170,
            0.8,
            attack_ms=9.0,
            partials=((1.0, 1.0), (2.0, 0.12)),
            lowpass=4800,
        ),
        in_ms=8.0,
    )

    # Samples are peak-normalised the same; relative loudness is set from the
    # measured A-weighted loudness against TARGETS below, and the resulting
    # per-event gains are written into js/audio.js.
    return {name: norm(sig, 0.95) for name, sig in sounds.items()}


MASTER = 0.55  # keep in step with SFX_MASTER in js/audio.js

# Target effective A-weighted loudness (uncalibrated scale, same as
# measure()): a calm mix with a narrow range. Controls 28-33, actions 38-41,
# stings 42-44; wrong (40) sits just over good (38); level clear is only
# 6 dB over a good tap.
TARGETS = {
    # A-weighted mean-square level (dB): controls -33..-32, actions -30..-29,
    # stings -27. Wrong (-29) sits just above good (-30).
    "ui.tap": -33.0,
    "select.grid": -33.0,
    "select.difficulty": -33.0,
    "pick.reroll": -32.0,
    "game.good": -30.0,
    "game.wrong": -29.0,
    "round.clear": -27.0,
    "round.next": -30.0,
    "session.start": -29.0,
    "session.end": -27.0,
    "timer.warn": -32.0,
    "pause": -30.0,
    "resume": -29.0,
    "flow.ping": -30.0,
}


def a_weight_mean_db(sig):
    """A-weighted mean-square level (dB) over the sample. Unlike a sum over
    the whole file, a longer tail does not by itself read as louder, so a
    short tap and a long swell can be balanced on one scale."""
    spectrum = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    freqs[0] = 1e-3
    ra = (
        12194.0**2
        * freqs**4
        / (
            (freqs**2 + 20.6**2)
            * np.sqrt((freqs**2 + 107.7**2) * (freqs**2 + 737.9**2))
            * (freqs**2 + 12194.0**2)
        )
    )
    weighted = np.fft.irfft(spectrum * ra, n=len(sig))
    return float(10.0 * np.log10(np.mean(weighted**2) + 1e-20))


def decode_level(path):
    """Measure the shipped AAC file, not just the float source."""
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, "d.wav")
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-ac", "1", wav],
            check=True,
        )
        with wave.open(wav, "rb") as w:
            pcm = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2")
    return a_weight_mean_db(pcm.astype(np.float64) / 32768.0)


def write_gains(gains):
    """Keep SFX_TABLE gains in js/audio.js in step with the measured files."""
    target = os.path.join(HERE, "..", "js", "audio.js")
    text = open(target, encoding="utf-8").read()
    for name, gain in gains.items():
        pattern = re.compile(
            r'("%s": \{\n\s+file: "[^"]+",\n\s+gain: )([0-9.]+)(,)'
            % re.escape(name)
        )
        text, count = pattern.subn(
            lambda m: f"{m.group(1)}{gain:.2f}{m.group(3)}", text, count=1
        )
        if count != 1:
            raise SystemExit(f"js/audio.js: no gain entry for {name}")
    with open(target, "w", encoding="utf-8") as fh:
        fh.write(text)


def to_wav(path, sig):
    pcm = np.clip(sig, -1.0, 1.0)
    pcm = (pcm * 32767.0).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def encode(sig, out_path):
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, "s.wav")
        to_wav(wav, sig)
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                wav,
                "-c:a",
                "aac",
                "-b:a",
                BITRATE,
                "-ac",
                "1",
                "-ar",
                str(SR),
                "-movflags",
                "+faststart",
                out_path,
            ],
            check=True,
        )


def main():
    os.makedirs(OUT, exist_ok=True)
    sounds = build()
    missing = [name for name in TARGETS if name not in sounds]
    extra = [name for name in sounds if name not in TARGETS]
    if missing or extra:
        raise SystemExit(f"TARGETS/sounds mismatch: missing={missing} extra={extra}")
    gains = {}
    total = 0
    print(f"{'event':17s} {'bytes':>6s} {'ms':>5s} {'A-wt':>6s} {'target':>6s} {'gain':>5s}")
    for name in sorted(sounds):
        path = os.path.join(OUT, name.replace(".", "-") + ".m4a")
        encode(sounds[name], path)
        size = os.path.getsize(path)
        total += size
        level = decode_level(path)
        gain = 10.0 ** ((TARGETS[name] - level) / 20.0) / MASTER
        # A low-frequency sample (the thud) needs a little over unity to land
        # at its target on a phone speaker; cap there so peaks stay ~0.8 FS.
        gain = float(min(1.5, max(0.02, gain)))
        gains[name] = gain
        ms = round(len(sounds[name]) * 1000.0 / SR)
        print(
            f"{name:17s} {size:6d} {ms:5d} {level:6.1f} {TARGETS[name]:6.1f} {gain:5.2f}"
        )
    print(f"{'total':17s} {total:6d} B")
    write_gains(gains)
    return 0


if __name__ == "__main__":
    sys.exit(main())
