#!/usr/bin/env python3
"""Build the game's one-shot sound samples into assets/sfx/*.m4a.

Every sound is synthesised from scratch here (no recordings, no external
assets) and encoded to mono AAC, which decodeAudioData handles in every
current browser. Re-run after changing any parameter:

    python3 scripts/build-sfx.py

Requires: python3 with numpy, and ffmpeg on PATH.
"""
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "sfx")
SR = 32000
BITRATE = "48k"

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


def build():
    sounds = {}

    # Any discrete UI press: a muted ceramic tick on C#5.
    sounds["ui-tap"] = fade_edges(
        mix(70, (0, woodblock(C5S, 65, 13, 0.55, noise_band=(1600, 2800)))
        )
    )

    # Dice re-roll: two soft ticks 40 ms apart over a short breath sweep.
    sounds["pick-reroll"] = fade_edges(
        mix(
            260,
            (0, rattle(240, 0.42, 2, seed=14, lo=900, hi=2400)),
            (0, chime(130, 240, 110, 0.16, partials=((1.0, 1.0),))),
            (40, woodblock(B4, 60, 12, 0.3, seed=15)),
        )
    )

    # Correct tap: a felt mallet on E5; the player steps it up the scale.
    sounds["game-good"] = fade_edges(
        mallet(E5, 190, 75, 0.95, index=1.1, ratio=2.0, attack_ms=2.0)
    )

    # Wrong tap: a soft clay thud, A3 down to E3; a dip, not a buzzer.
    sounds["game-wrong"] = fade_edges(
        thud(220.0, 164.81, 230, 110, 0.95, noise_ms=16.0, noise_lo=140, noise_hi=520)
    )

    # Level cleared: E5 - G#5 - B5, warm FM bells staggered 110 ms.
    sounds["round-clear"] = fade_edges(
        mix(
            900,
            (0, mallet(E5, 520, 300, 0.62, index=0.8, ratio=2.0, attack_ms=3.0)),
            (110, mallet(GS5, 520, 300, 0.62, index=0.8, ratio=2.0, attack_ms=3.0)),
            (220, mallet(B5, 620, 380, 0.68, index=0.8, ratio=2.0, attack_ms=3.0)),
        ),
        out_ms=30,
    )

    # Next level starts: a two-note lift, B4 into E5.
    sounds["round-next"] = fade_edges(
        mix(
            520,
            (0, mallet(B4, 260, 170, 0.6, index=1.0, ratio=2.0, attack_ms=3.0)),
            (120, mallet(E5, 360, 190, 0.66, index=1.0, ratio=2.0, attack_ms=3.0)),
        )
    )

    # Session starts: an open fifth, E4 + B4, warming up over 180 ms.
    sounds["session-start"] = fade_edges(
        mix(
            940,
            (0, pad(E4, 900, 500, 0.62, attack_ms=180)),
            (0, pad(B4, 900, 500, 0.5, attack_ms=180, detune_cents=4)),
            (0, breath(900, 0.10, 4000)),
        )
    )

    # Session ends: a slow descent B4, G#4, E4 with long tails.
    sounds["session-end"] = fade_edges(
        mix(
            1300,
            (0, mallet(B4, 900, 450, 0.5, index=0.6, ratio=2.0, attack_ms=6.0)),
            (220, mallet(GS4, 900, 450, 0.5, index=0.6, ratio=2.0, attack_ms=6.0)),
            (440, mallet(E4, 820, 600, 0.56, index=0.6, ratio=2.0, attack_ms=6.0)),
        ),
        out_ms=60,
    )

    # Last seconds: two soft ticks on C#5, 90 ms apart.
    sounds["timer-warn"] = fade_edges(
        mix(
            180,
            (0, woodblock(C5S, 50, 12, 0.5, noise_band=(1400, 2400))),
            (90, woodblock(C5S, 50, 12, 0.36, noise_band=(1400, 2400))),
        )
    )

    # Pause: a muted celeste glide E5 down to C#5.
    sounds["pause"] = fade_edges(glide(E5, C5S, 200, 120, 0.62, attack_ms=4.0))
    # Resume: the same glide opening back up.
    sounds["resume"] = fade_edges(glide(C5S, E5, 180, 110, 0.62, attack_ms=4.0))

    # Flow streak: a soft high ping on E6 with a shimmer voice.
    sounds["flow-ping"] = fade_edges(
        mix(
            330,
            (0, mallet(E6, 320, 160, 0.62, index=0.4, ratio=3.0, attack_ms=2.0)),
            (0, mallet(E6 * 1.004, 320, 150, 0.2, index=0.3, ratio=3.0, attack_ms=2.0)),
        )
    )

    # Every sample is normalised to the same peak; relative loudness lives in
    # the player (SFX table in js/audio.js), so the mix is tuned in one place.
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


def main():
    os.makedirs(OUT, exist_ok=True)
    sounds = build()
    total = 0
    for name in sorted(sounds):
        path = os.path.join(OUT, name + ".m4a")
        encode(sounds[name], path)
        size = os.path.getsize(path)
        total += size
        ms = round(len(sounds[name]) * 1000.0 / SR)
        peak = float(np.max(np.abs(sounds[name])))
        print(f"{name:14s} {size:6d} B  {ms:5d} ms  peak {peak:.2f}")
    print(f"{'total':14s} {total:6d} B")
    return 0


if __name__ == "__main__":
    sys.exit(main())
