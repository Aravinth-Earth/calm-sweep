#!/usr/bin/env python3
"""Build the game's one-shot sound samples into assets/sfx/*.m4a.

Every sound is synthesised from scratch here (no recordings, no external
assets) and encoded to mono AAC, which decodeAudioData handles in every
current browser. Re-run after changing any parameter:

    python3 scripts/build-sfx.py

Requires: python3 with numpy, and ffmpeg on PATH.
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


def cosine_env(n, attack_ms, tau_ms, release_ms=None):
    x = np.arange(n) / float(SR)
    a = np.clip(x / (attack_ms / 1000.0), 0, 1)
    a = 0.5 - 0.5 * np.cos(np.pi * a)
    e = a * np.exp(-x / (tau_ms / 1000.0))
    if release_ms:
        k = min(n_of(release_ms), n)
        e[n - k :] *= np.linspace(1, 0, k) ** 2
    return e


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


def fade_edges(sig, in_ms=2.0, out_ms=10.0):
    n = len(sig)
    k_in = min(n_of(in_ms), n)
    if k_in > 0:
        sig[:k_in] *= np.linspace(0, 1, k_in) ** 2
    k_out = min(n_of(out_ms), n)
    if k_out > 0:
        sig[n - k_out :] *= np.linspace(1, 0, k_out) ** 2
    return sig


# --- timbres ------------------------------------------------------------


def mallet(freq, ms, tau_ms, peak, index=2.0, ratio=2.0, attack_ms=2.0):
    """Felted FM mallet: one carrier, a fast-decaying modulator and a quiet
    second partial."""
    n = n_of(ms)
    x = t_of(n)
    env = cosine_env(n, attack_ms, tau_ms)
    idx = index * np.exp(-x / (tau_ms / 2000.0))
    body = np.sin(2 * np.pi * freq * x + np.sin(2 * np.pi * freq * ratio * x) * idx)
    partial = 0.2 * np.sin(2 * np.pi * freq * 2.0 * x + 0.4) * np.exp(
        -x / (tau_ms / 1600.0)
    )
    return norm((body + partial) * env, peak)


def thud(f0, f1, ms, tau_ms, peak, noise_ms=14.0, noise_lo=140, noise_hi=520, seed=7):
    """Soft clay thud: a short downward glide plus a low noise puff."""
    n = n_of(ms)
    x = t_of(n)
    f = f0 + (f1 - f0) * np.clip(x / 0.09, 0, 1)
    phase = 2 * np.pi * np.cumsum(f) / float(SR)
    body = np.sin(phase) * cosine_env(n, 8.0, tau_ms)
    body += 0.18 * np.sin(2 * phase) * cosine_env(n, 4.0, tau_ms * 0.5)
    nz = fft_band(noise(n, seed), noise_lo, noise_hi) * cosine_env(n, 2.0, noise_ms)
    return norm(body + 0.55 * nz, peak)


def woodblock(freq, ms, tau_ms, peak, seed=3, noise_band=(1400, 2600)):
    """Ceramic tick: short sine body plus a band-passed noise transient."""
    n = n_of(ms)
    x = t_of(n)
    tone = np.sin(2 * np.pi * freq * x) * cosine_env(n, 2.5, tau_ms)
    tone += 0.35 * np.sin(2 * np.pi * freq * 2.41 * x) * cosine_env(
        n, 1.5, tau_ms * 0.55
    )
    nz = fft_band(noise(n, seed), noise_band[0], noise_band[1]) * cosine_env(
        n, 1.0, 5.0
    )
    return norm(tone + 0.28 * nz, peak)


def chime(freq, ms, tau_ms, peak, partials=((1.0, 1.0), (2.76, 0.3), (5.4, 0.1))):
    n = n_of(ms)
    x = t_of(n)
    sig = np.zeros(n)
    for ratio, amp in partials:
        sig += amp * np.sin(2 * np.pi * freq * ratio * x + 0.6 * ratio) * np.exp(
            -x / (tau_ms / 1000.0 / (1 + 0.45 * ratio))
        )
    return norm(sig * cosine_env(n, 12, tau_ms * 1.15), peak)


def glide(f0, f1, ms, tau_ms, peak, attack_ms=4.0, harmonics=0.2, lowpass=5000):
    n = n_of(ms)
    x = t_of(n)
    k = np.clip(x / (ms / 1000.0), 0, 1)
    f = f0 * (f1 / f0) ** k
    phase = 2 * np.pi * np.cumsum(f) / float(SR)
    sig = np.sin(phase) + harmonics * np.sin(2 * phase)
    return norm(fft_band(sig * cosine_env(n, attack_ms, tau_ms), 80, lowpass), peak)


def pad(freq, ms, tau_ms, peak, attack_ms=180.0, detune_cents=0.0):
    """Warm sustained sine pair for the opening/closing stings."""
    n = n_of(ms)
    x = t_of(n)
    f = freq * (2.0 ** (detune_cents / 1200.0))
    sig = np.sin(2 * np.pi * freq * x) + 0.6 * np.sin(2 * np.pi * f * x + 0.5)
    return norm(sig * cosine_env(n, attack_ms, tau_ms), peak)


def breath(ms, level, lowpass, seed=21):
    n = n_of(ms)
    x = t_of(n)
    nz = fft_band(noise(n, seed), 120, lowpass)
    env = cosine_env(n, 60.0, ms * 0.45)
    return norm(nz * env, level)


def rattle(ms, peak, bursts=2, seed=11, lo=900, hi=2400):
    n = n_of(ms)
    nz = fft_band(noise(n, seed), lo, hi)
    env = np.zeros(n)
    step = ms * 0.72 / bursts
    for i in range(bursts):
        start = n_of(i * step)
        seg = min(n_of(30), n - start)
        if seg > 0:
            env[start : start + seg] += cosine_env(seg, 2.0, 12.0 + i * 4)[:seg]
    return norm(nz * env, peak)


# --- the palette --------------------------------------------------------

# E major pentatonic: E, F#, G#, B, C#. Consonant in any order, so the
# correct-tap steps never clash and the cap at C#6 never sounds broken.
E4 = 329.63
B4 = 493.88
C5S = 554.37
E5 = 659.25
FS5 = 739.99
GS5 = 830.61
B5 = 987.77
CS6 = 1108.73
E6 = 1318.51
GS4 = 415.30
G4 = 392.00


def build():
    sounds = {}

    # Any discrete UI press: a muted ceramic tick on C#5.
    sounds["ui.tap"] = fade_edges(
        mix(70, (0, woodblock(C5S, 65, 13, 0.55, noise_band=(1600, 2800)))
        )
    )

    # Dice re-roll: a light high rattle plus two ceramic ticks. No sub tone:
    # the first build had a 130 Hz chime that read louder and bassier than
    # every other control on a phone speaker. High-passed at 220 Hz.
    sounds["pick.reroll"] = fade_edges(
        fft_band(
            mix(
                230,
                (0, rattle(190, 0.34, 3, seed=14, lo=1200, hi=3200)),
                (0, woodblock(B4, 55, 11, 0.28, seed=15, noise_band=(1800, 3600))),
                (85, woodblock(E5, 55, 11, 0.22, seed=16, noise_band=(2000, 4000))),
                (0, chime(E5, 120, 60, 0.07, partials=((1.0, 1.0), (2.76, 0.2)))),
            ),
            220,
            6500,
        )
    )

    # Progressive selects: one sample per selector, stepped with playback
    # rate (and a gain lean) in js/audio.js. Grid climbs E5 to C#6 (brighter,
    # shorter); difficulty descends B4 to E4 (darker, longer, heavier).
    sounds["select.grid"] = fade_edges(
        mix(
            100,
            (0, woodblock(E5, 90, 20, 0.7, seed=31, noise_band=(2200, 4800))),
            (0, chime(E6, 70, 35, 0.06, partials=((1.0, 1.0),))),
        )
    )
    sounds["select.difficulty"] = fade_edges(
        mix(
            140,
            (0, woodblock(B4, 110, 24, 0.7, seed=32, noise_band=(1000, 2600))),
            (0, breath(120, 0.05, 2200)),
        )
    )

    # Correct tap: a felt mallet on E5; the player steps it up the scale.
    sounds["game.good"] = fade_edges(
        mallet(E5, 190, 75, 0.95, index=1.1, ratio=2.0, attack_ms=2.0)
    )

    # Wrong tap: two descending ceramic knocks (C#5 into G4) over a short mid
    # thud. The first build sat at 220 Hz and down, which a phone speaker
    # barely reproduces, so the cue was inaudible on device.
    sounds["game.wrong"] = fade_edges(
        mix(
            240,
            (0, thud(392.0, 294.0, 210, 80, 0.72, noise_ms=18.0, noise_lo=260, noise_hi=1500)),
            (0, woodblock(C5S, 70, 16, 0.5, seed=19, noise_band=(900, 2400))),
            (42, woodblock(G4, 75, 18, 0.42, seed=23, noise_band=(800, 2200))),
        )
    )

    # Level cleared: E5 - G#5 - B5, warm FM bells staggered 110 ms.
    sounds["round.clear"] = fade_edges(
        mix(
            900,
            (0, mallet(E5, 520, 300, 0.62, index=0.8, ratio=2.0, attack_ms=3.0)),
            (110, mallet(GS5, 520, 300, 0.62, index=0.8, ratio=2.0, attack_ms=3.0)),
            (220, mallet(B5, 620, 380, 0.68, index=0.8, ratio=2.0, attack_ms=3.0)),
        ),
        out_ms=30,
    )

    # Next level starts: a two-note lift, B4 into E5.
    sounds["round.next"] = fade_edges(
        mix(
            520,
            (0, mallet(B4, 260, 170, 0.6, index=1.0, ratio=2.0, attack_ms=3.0)),
            (120, mallet(E5, 360, 190, 0.66, index=1.0, ratio=2.0, attack_ms=3.0)),
        )
    )

    # Session starts: an open fifth, E4 + B4, warming up over 180 ms.
    sounds["session.start"] = fade_edges(
        mix(
            940,
            (0, pad(E4, 900, 500, 0.62, attack_ms=180)),
            (0, pad(B4, 900, 500, 0.5, attack_ms=180, detune_cents=4)),
            (0, breath(900, 0.10, 4000)),
        )
    )

    # Session ends: a slow descent B4, G#4, E4 with long tails.
    sounds["session.end"] = fade_edges(
        mix(
            1300,
            (0, mallet(B4, 900, 450, 0.5, index=0.6, ratio=2.0, attack_ms=6.0)),
            (220, mallet(GS4, 900, 450, 0.5, index=0.6, ratio=2.0, attack_ms=6.0)),
            (440, mallet(E4, 820, 600, 0.56, index=0.6, ratio=2.0, attack_ms=6.0)),
        ),
        out_ms=60,
    )

    # Last seconds: two soft ticks on C#5, 90 ms apart.
    sounds["timer.warn"] = fade_edges(
        mix(
            180,
            (0, woodblock(C5S, 50, 12, 0.5, noise_band=(1400, 2400))),
            (90, woodblock(C5S, 50, 12, 0.36, noise_band=(1400, 2400))),
        )
    )

    # Pause and resume now differ on four axes at once, not just direction:
    # pause is a low, dark, settling knock (E4 into C#4, mallet + low breath,
    # 300 ms); resume is a bright, short opening (E5 then G#5 ceramic ticks
    # with air, 150 ms).
    sounds["pause"] = fade_edges(
        mix(
            300,
            (0, mallet(E4, 260, 120, 0.7, index=0.5, ratio=1.5, attack_ms=6.0)),
            (110, mallet(277.18, 240, 140, 0.55, index=0.4, ratio=1.5, attack_ms=8.0)),
            (0, breath(300, 0.05, 1200)),
        )
    )
    sounds["resume"] = fade_edges(
        mix(
            260,
            (0, mallet(E5, 200, 95, 0.72, index=1.0, ratio=2.0, attack_ms=2.0)),
            (60, mallet(GS5, 220, 110, 0.64, index=1.0, ratio=2.0, attack_ms=2.0)),
            (0, breath(260, 0.06, 5200)),
        )
    )

    # Flow streak: a soft high ping on E6 with a shimmer voice.
    sounds["flow.ping"] = fade_edges(
        mix(
            330,
            (0, mallet(E6, 320, 160, 0.62, index=0.4, ratio=3.0, attack_ms=2.0)),
            (0, mallet(E6 * 1.004, 320, 150, 0.2, index=0.3, ratio=3.0, attack_ms=2.0)),
        )
    )

    # Samples are peak-normalised the same; relative loudness is set from the
    # measured A-weighted loudness against TARGETS below, and the resulting
    # per-event gains are written into js/audio.js.
    return {name: norm(sig, 0.95) for name, sig in sounds.items()}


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


MASTER = 0.55  # keep in step with SFX_MASTER in js/audio.js

# Target effective A-weighted loudness (uncalibrated scale, same as
# measure()): controls sit below actions, which sit below stings. The
# ordering is the design; the exact numbers only make the gaps repeatable.
TARGETS = {
    # Controls 34-47 < actions 52-56 < stings 58-61. Wrong (52) is not
    # weaker than good (52), and level clear sits only 6 dB over a good tap
    # so it reads as a payoff, not a jump in volume.
    "ui.tap": 34.0,
    "select.grid": 35.0,
    "select.difficulty": 35.0,
    "pick.reroll": 41.0,
    "game.good": 52.0,
    "game.wrong": 52.0,
    "round.clear": 58.0,
    "round.next": 55.0,
    "session.start": 56.0,
    "session.end": 60.0,
    "timer.warn": 44.0,
    "pause": 47.0,
    "resume": 50.0,
    "flow.ping": 53.0,
}


def a_weight_db(sig):
    """A-weighted level of a mono buffer, consistent across events."""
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
    weight = 20.0 * np.log10(ra) + 2.0
    bands = 20.0 * np.log10(np.abs(spectrum) + 1e-12) + weight
    return float(10.0 * np.log10((10.0 ** (bands / 10.0)).sum() + 1e-20))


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
    return a_weight_db(pcm.astype(np.float64) / 32768.0)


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
        gain = float(min(1.5, max(0.15, gain)))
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
