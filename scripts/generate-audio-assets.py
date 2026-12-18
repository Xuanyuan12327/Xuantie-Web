"""
Deterministic procedural audio asset generator for XUANTIE (M2-04 & M2-05).
Uses Python stdlib + NumPy only (no external binaries required):
  - 41 SfxName cues (44.1 kHz, 16-bit PCM mono) -> public/art/audio/sfx/
  - 14 Adaptive BGM dual-layer stems (22.05 kHz, overlap-added seamless loops) -> public/art/audio/bgm/
  - 4 Biome Ambience loops (22.05 kHz, overlap-added seamless loops) -> public/art/audio/ambience/
  - 6 Tactical Voice / Horn Stingers (44.1 kHz, 16-bit PCM mono) -> public/art/audio/voice/
"""
import hashlib
import math
import os
import wave
from pathlib import Path
import numpy as np

WEB_ROOT = Path(__file__).resolve().parent.parent
AUDIO_ROOT = WEB_ROOT / "public" / "art" / "audio"
SR_SFX = 44100
SR_BGM = 22050


def seeded_rng(tag: str) -> np.random.Generator:
    digest = hashlib.sha256(tag.encode("utf-8")).digest()
    seed = int.from_bytes(digest[:8], "little")
    return np.random.default_rng(seed)


def write_wav_mono(path: Path, data: np.ndarray, sr: int, peak_db: float = -1.2) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    x = np.nan_to_num(data.astype(np.float64), nan=0.0, posinf=0.0, neginf=0.0)
    x -= np.mean(x)
    # Soft-clip saturation before final normalization for punch without harsh digital clipping
    x = np.tanh(x * 1.15)
    max_val = float(np.max(np.abs(x)))
    if max_val > 1e-8:
        target = 10.0 ** (peak_db / 20.0)
        x = x * (target / max_val)
    pcm = np.clip(np.round(x * 32767.0), -32767, 32767).astype("<i2")
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def fft_band_filter(sig: np.ndarray, sr: int, lo_hz: float, hi_hz: float) -> np.ndarray:
    n = len(sig)
    spec = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    mask = np.ones_like(freqs)
    if lo_hz > 0.0:
        mask *= np.clip((freqs - lo_hz * 0.7) / max(1.0, lo_hz * 0.6), 0.0, 1.0)
    if hi_hz < sr * 0.49:
        mask *= np.clip((hi_hz * 1.35 - freqs) / max(1.0, hi_hz * 0.65), 0.0, 1.0)
    return np.fft.irfft(spec * mask, n=n)


def fade_edges(sig: np.ndarray, sr: int, in_ms: float = 2.0, out_ms: float = 12.0) -> np.ndarray:
    out = sig.copy()
    n_in = min(len(out) // 3, int(sr * in_ms / 1000.0))
    n_out = min(len(out) // 2, int(sr * out_ms / 1000.0))
    if n_in > 0:
        out[:n_in] *= np.linspace(0.0, 1.0, n_in)
    if n_out > 0:
        out[-n_out:] *= np.linspace(1.0, 0.0, n_out)
    return out


def freq_sweep(t: np.ndarray, f0: float, f1: float, exp_curve: float = 1.0) -> np.ndarray:
    frac = np.clip(t / max(t[-1], 1e-6), 0.0, 1.0) ** exp_curve
    inst_f = f0 + (f1 - f0) * frac
    dt = t[1] - t[0] if len(t) > 1 else 1.0 / SR_SFX
    phase = 2.0 * np.pi * np.cumsum(inst_f) * dt
    return np.sin(phase)


def modal_ring(t: np.ndarray, base_freq: float, ratios: list[tuple[float, float, float]]) -> np.ndarray:
    acc = np.zeros_like(t)
    for r, amp, decay in ratios:
        acc += amp * np.sin(2.0 * np.pi * base_freq * r * t) * np.exp(-decay * t)
    return acc


def metallic_blade_partials() -> list[tuple[float, float, float]]:
    return [(1.0, 0.7, 9.0), (2.76, 0.55, 13.0), (5.40, 0.4, 18.0), (8.93, 0.25, 24.0), (13.2, 0.14, 30.0)]


def chime_partials() -> list[tuple[float, float, float]]:
    return [(1.0, 0.85, 4.5), (2.0, 0.45, 7.0), (3.02, 0.28, 10.5), (4.5, 0.15, 14.0)]


def synth_sfx(name: str) -> np.ndarray:
    rng = seeded_rng(f"sfx:{name}")
    sr = SR_SFX

    def mk_t(dur: float) -> tuple[np.ndarray, np.ndarray]:
        n = int(sr * dur)
        return np.arange(n, dtype=np.float64) / sr, rng.standard_normal(n)

    if name == "uiMove":
        t, n = mk_t(0.085)
        click = fft_band_filter(n, sr, 2400, 6200) * np.exp(-95.0 * t) * 0.55
        tone = modal_ring(t, 920.0, [(1.0, 0.7, 36.0), (2.3, 0.3, 48.0)])
        return fade_edges(click + tone, sr, 1.0, 10.0)

    if name == "uiClick":
        t, n = mk_t(0.14)
        ceramic = modal_ring(t, 740.0, chime_partials()) + 0.5 * modal_ring(np.maximum(0.0, t - 0.025), 1108.0, chime_partials()) * (t >= 0.025)
        snap = fft_band_filter(n, sr, 1800, 5200) * np.exp(-85.0 * t) * 0.4
        return fade_edges(ceramic + snap, sr, 1.0, 16.0)

    if name in ("slash", "heavySlash"):
        heavy = name == "heavySlash"
        t, n = mk_t(0.42 if heavy else 0.26)
        whoosh = fft_band_filter(n, sr, 650 if heavy else 1100, 5400)
        env = np.sin(np.pi * np.clip(t / (0.19 if heavy else 0.12), 0.0, 1.0)) ** 1.2 * np.exp(-(5.5 if heavy else 9.0) * t)
        blade = modal_ring(t, 520.0 if heavy else 790.0, metallic_blade_partials()) * np.exp(-(4.5 if heavy else 8.0) * t) * 0.5
        sweep = freq_sweep(t, 440 if heavy else 680, 110 if heavy else 180, 0.55) * np.exp(-9.0 * t) * 0.65
        return fade_edges(whoosh * env * 1.4 + blade + sweep, sr, 2.0, 24.0)

    if name in ("hit", "heavyHit", "impactHit"):
        dur = 0.38 if name == "heavyHit" else 0.26 if name == "impactHit" else 0.20
        t, n = mk_t(dur)
        sub_f0 = 165.0 if name == "heavyHit" else 190.0 if name == "impactHit" else 155.0
        sub = freq_sweep(t, sub_f0, 36.0, 0.35) * np.exp(-(8.5 if name == "heavyHit" else 14.0) * t)
        crack = fft_band_filter(n, sr, 900, 6200) * np.exp(-42.0 * t) * 0.9
        crunch = fft_band_filter(n, sr, 180, 1100) * np.exp(-18.0 * t) * 0.65
        ring = modal_ring(t, 310.0, metallic_blade_partials()) * np.exp(-14.0 * t) * 0.25
        return fade_edges(sub * 1.2 + crack + crunch + ring, sr, 1.0, 20.0)

    if name in ("block", "parry", "parryCue"):
        if name == "parryCue":
            t, n = mk_t(0.28)
            spark = fft_band_filter(n, sr, 4200, 10500) * np.exp(-36.0 * t) * 0.45
            bell = modal_ring(t, 1760.0, metallic_blade_partials()) * 0.8 + modal_ring(np.maximum(0.0, t - 0.03), 2637.0, metallic_blade_partials()) * (t >= 0.03) * 0.6
            return fade_edges(bell + spark, sr, 1.0, 22.0)
        if name == "parry":
            t, n = mk_t(0.62)
            clang = modal_ring(t, 1046.5, metallic_blade_partials()) * 0.95 + modal_ring(t, 1568.0, metallic_blade_partials()) * 0.65
            spark = fft_band_filter(n, sr, 2800, 9500) * np.exp(-28.0 * t) * 0.8
            thump = freq_sweep(t, 220.0, 52.0, 0.3) * np.exp(-18.0 * t) * 0.65
            return fade_edges(clang + spark + thump, sr, 1.0, 35.0)
        t, n = mk_t(0.24)
        clang = modal_ring(t, 640.0, metallic_blade_partials()) * 0.75
        thud = freq_sweep(t, 180.0, 62.0, 0.4) * np.exp(-22.0 * t) * 0.55
        grit = fft_band_filter(n, sr, 1200, 4800) * np.exp(-32.0 * t) * 0.45
        return fade_edges(clang + thud + grit, sr, 1.0, 18.0)

    if name in ("shoot", "gunfire", "rail"):
        dur = 0.72 if name == "rail" else 0.24 if name == "gunfire" else 0.22
        t, n = mk_t(dur)
        f0 = 1950.0 if name == "rail" else 880.0 if name == "gunfire" else 980.0
        beam = freq_sweep(t, f0, 82.0, 0.28) * np.exp(-(5.5 if name == "rail" else 16.0) * t)
        snap = fft_band_filter(n, sr, 1600, 8500) * np.exp(-(10.0 if name == "rail" else 34.0) * t) * 0.9
        body = fft_band_filter(n, sr, 140, 900) * np.exp(-(7.0 if name == "rail" else 18.0) * t) * 0.75
        if name == "rail":
            harm = modal_ring(t, 440.0, [(1.0, 0.5, 4.0), (3.1, 0.4, 6.0), (7.2, 0.25, 9.0)])
            return fade_edges(beam + snap + body + harm * 0.55, sr, 1.5, 45.0)
        return fade_edges(beam + snap + body, sr, 1.0, 20.0)

    if name in ("explosion", "slam", "ko", "staggerBreak", "break", "guardBreak"):
        dur = 0.92 if name == "ko" else 0.76 if name == "explosion" else 0.62 if name == "staggerBreak" else 0.52
        t, n = mk_t(dur)
        sub = freq_sweep(t, 150.0 if name != "guardBreak" else 240.0, 28.0, 0.35) * np.exp(-5.0 * t)
        rumble = fft_band_filter(n, sr, 35, 380) * np.exp(-4.2 * t) * 1.35
        shatter = fft_band_filter(n, sr, 1400, 7400) * np.exp(-12.0 * t) * (1.0 if "Break" in name or name == "break" else 0.6)
        metal = modal_ring(t, 280.0, metallic_blade_partials()) * np.exp(-7.0 * t) * (0.75 if "Break" in name else 0.25)
        return fade_edges(sub + rumble + shatter + metal, sr, 1.5, 50.0)

    if name in ("dash", "jump", "airJump", "launch", "teleport"):
        dur = 0.34 if name in ("dash", "teleport") else 0.24
        t, n = mk_t(dur)
        if name == "teleport":
            warp = freq_sweep(t, 1650, 260, 0.45) * np.exp(-11.0 * t) * 0.7 + freq_sweep(t, 320, 2200, 0.6) * np.exp(-9.0 * t) * 0.5
            shimmer = fft_band_filter(n, sr, 2400, 9000) * np.exp(-13.0 * t) * 0.55
            return fade_edges(warp + shimmer, sr, 2.0, 25.0)
        f_start, f_end = (190, 920) if name != "dash" else (240, 1180)
        servo = freq_sweep(t, f_start, f_end, 0.55) * np.exp(-9.5 * t) * 0.65
        jet = fft_band_filter(n, sr, 700, 4600) * np.exp(-10.0 * t) * 0.85
        return fade_edges(servo + jet, sr, 2.0, 22.0)

    if name in ("land", "landHeavy"):
        heavy = name == "landHeavy"
        t, n = mk_t(0.42 if heavy else 0.22)
        sub = freq_sweep(t, 115 if heavy else 125, 30 if heavy else 44, 0.35) * np.exp(-(7.0 if heavy else 14.0) * t)
        gravel = fft_band_filter(n, sr, 90, 1400) * np.exp(-(9.0 if heavy else 17.0) * t) * 0.9
        clank = modal_ring(t, 195.0, metallic_blade_partials()) * np.exp(-14.0 * t) * 0.4
        return fade_edges(sub + gravel + clank, sr, 1.0, 24.0)

    if name in ("cast", "charge", "overdrive", "burst", "shieldUp", "heal"):
        dur = 0.78 if name in ("overdrive", "burst") else 0.46
        t, n = mk_t(dur)
        notes = {
            "heal": [587.33, 880.0, 1174.66],
            "shieldUp": [293.66, 440.0, 659.25],
            "cast": [392.0, 587.33, 880.0],
            "charge": [220.0, 329.63, 440.0],
            "overdrive": [293.66, 440.0, 587.33, 880.0],
            "burst": [196.0, 293.66, 587.33, 1174.66],
        }[name]
        chord = sum(modal_ring(t, f * (1.0 + 0.15 * t if name == "charge" else 1.0), chime_partials()) for f in notes) / len(notes)
        air = fft_band_filter(n, sr, 1100, 6500) * np.exp(-5.0 * t) * (0.95 if name == "burst" else 0.4)
        rise = freq_sweep(t, notes[0] * 0.5, notes[-1], 0.75) * np.exp(-4.0 * t) * 0.35
        return fade_edges(chord + air + rise, sr, 4.0, 45.0)

    if name in ("countdown", "go", "win", "lose"):
        if name == "countdown":
            t, _ = mk_t(0.28)
            return fade_edges(modal_ring(t, 587.33, chime_partials()) + 0.4 * modal_ring(t, 293.66, chime_partials()), sr, 2.0, 30.0)
        if name == "go":
            t, n = mk_t(0.58)
            fanfare = modal_ring(t, 587.33, chime_partials()) + 0.8 * modal_ring(t, 880.0, chime_partials()) + 0.65 * modal_ring(t, 1174.66, chime_partials())
            drum = freq_sweep(t, 140.0, 48.0, 0.35) * np.exp(-10.0 * t)
            return fade_edges(fanfare + drum + fft_band_filter(n, sr, 1800, 6500) * np.exp(-20.0 * t) * 0.4, sr, 2.0, 45.0)
        if name == "win":
            t, _ = mk_t(0.95)
            arp = [587.33, 739.99, 880.0, 1174.66]
            sig = np.zeros_like(t)
            for idx, f in enumerate(arp):
                off = idx * 0.11
                tt = np.maximum(0.0, t - off)
                sig += modal_ring(tt, f, chime_partials()) * (t >= off) * 0.65
            return fade_edges(sig, sr, 3.0, 60.0)
        t, _ = mk_t(0.92)
        arp = [440.0, 349.23, 293.66, 220.0]
        sig = np.zeros_like(t)
        for idx, f in enumerate(arp):
            off = idx * 0.14
            tt = np.maximum(0.0, t - off)
            sig += modal_ring(tt, f, metallic_blade_partials()) * (t >= off) * 0.55
        return fade_edges(sig, sr, 3.0, 60.0)

    if name in ("crit", "grab", "tech", "hazard", "hazardCue"):
        dur = 0.42 if name in ("crit", "hazardCue") else 0.28
        t, n = mk_t(dur)
        if name == "hazardCue":
            alarm = np.sin(2.0 * np.pi * 220.0 * t) * (0.6 + 0.4 * np.sin(2.0 * np.pi * 18.0 * t)) + 0.6 * np.sin(2.0 * np.pi * 311.13 * t)
            growl = freq_sweep(t, 160.0, 74.0, 0.4) * np.exp(-7.0 * t) * 0.9
            return fade_edges(alarm * np.exp(-5.5 * t) * 0.7 + growl + fft_band_filter(n, sr, 900, 3800) * np.exp(-16.0 * t) * 0.5, sr, 2.0, 30.0)
        if name == "crit":
            ring = modal_ring(t, 1318.5, metallic_blade_partials()) * 0.85
            punch = freq_sweep(t, 190.0, 40.0, 0.3) * np.exp(-11.0 * t) * 0.95
            crack = fft_band_filter(n, sr, 1800, 7800) * np.exp(-26.0 * t) * 0.75
            return fade_edges(ring + punch + crack, sr, 1.0, 32.0)
        servo = freq_sweep(t, 420.0 if name == "tech" else 260.0, 960.0 if name == "tech" else 88.0, 0.45) * np.exp(-12.0 * t)
        snap = fft_band_filter(n, sr, 800, 4200) * np.exp(-20.0 * t) * 0.7
        return fade_edges(servo + snap, sr, 2.0, 22.0)

    raise ValueError(f"Unhandled SFX name: {name}")


def overlap_loop(buf: np.ndarray, loop_samples: int) -> np.ndarray:
    """Fold tail energy back into the loop start so the seam repeats with zero discontinuity."""
    out = buf[:loop_samples].copy()
    tail = buf[loop_samples:]
    n = min(len(tail), loop_samples)
    if n > 0:
        out[:n] += tail[:n]
    return out


def synth_bgm_pair(track_key: str, bpm: float, root_hz: float, scale_semis: list[int], has_combat: bool) -> tuple[np.ndarray, np.ndarray | None]:
    sr = SR_BGM
    beats_total = 16  # 4 bars in 4/4 for tight yet musical loop
    loop_sec = beats_total * 60.0 / bpm
    loop_n = int(round(loop_sec * sr))
    tail_n = int(1.6 * sr)
    total_n = loop_n + tail_n
    t_full = np.arange(total_n, dtype=np.float64) / sr
    rng = seeded_rng(f"bgm:{track_key}")

    def add_note(buf: np.ndarray, start_sec: float, freq: float, dur: float, amp: float, kind: str) -> None:
        i0 = int(start_sec * sr)
        if i0 >= len(buf):
            return
        n = min(int(dur * sr), len(buf) - i0)
        if n <= 4:
            return
        tt = np.arange(n, dtype=np.float64) / sr
        if kind == "guzheng":
            w = (
                0.7 * np.sin(2.0 * np.pi * freq * tt) * np.exp(-5.0 * tt)
                + 0.4 * np.sin(2.0 * np.pi * 2.0 * freq * tt) * np.exp(-8.0 * tt)
                + 0.25 * np.sin(2.0 * np.pi * 3.0 * freq * tt) * np.exp(-12.0 * tt)
            )
            w *= np.minimum(1.0, tt / 0.005)
        elif kind == "bell":
            w = modal_ring(tt, freq, chime_partials()) * np.minimum(1.0, tt / 0.004)
        elif kind == "bass":
            w = (0.75 * np.sin(2.0 * np.pi * freq * tt) + 0.3 * np.tanh(1.6 * np.sin(2.0 * np.pi * 2.0 * freq * tt))) * np.exp(-3.5 * tt)
            w *= np.minimum(1.0, tt / 0.008)
        elif kind == "taiko":
            w = freq_sweep(tt, 128.0, 42.0, 0.32) * np.exp(-9.0 * tt)
            w += fft_band_filter(rng.standard_normal(n), sr, 180, 1400) * np.exp(-24.0 * tt) * 0.45
        elif kind == "hat":
            w = fft_band_filter(rng.standard_normal(n), sr, 4200, 9800) * np.exp(-38.0 * tt) * 0.45
        else:
            w = modal_ring(tt, freq, metallic_blade_partials()) * np.exp(-6.0 * tt)
        buf[i0 : i0 + n] += w * amp

    # Base bed: evolving warm drone + pentatonic guzheng / bell melody
    base_raw = np.zeros(total_n, dtype=np.float64)
    # Slow breathing pad modulated cleanly over exact loop period (continuous cosine phase!)
    mod_env = 0.55 + 0.45 * np.sin(2.0 * np.pi * t_full / loop_sec)
    base_raw[:loop_n] += (
        0.16 * np.sin(2.0 * np.pi * root_hz * t_full[:loop_n])
        + 0.11 * np.sin(2.0 * np.pi * root_hz * 1.5 * t_full[:loop_n])
    ) * mod_env[:loop_n]

    eighth = 30.0 / bpm
    melody_pattern = [0, 2, 4, 3, 2, 4, 5, 2, 0, 3, 4, 2, 5, 4, 3, 1]
    for step in range(32):
        st = step * eighth
        if step % 2 == 0 or (step % 7 == 3):
            deg = scale_semis[melody_pattern[step % len(melody_pattern)] % len(scale_semis)]
            f = root_hz * 4.0 * (2.0 ** (deg / 12.0))
            add_note(base_raw, st, f, 0.85, 0.34, "guzheng")
        if step % 8 == 0:
            deg = scale_semis[(step // 8) % len(scale_semis)]
            add_note(base_raw, st, root_hz * (2.0 ** (deg / 12.0)), 1.4, 0.42, "bass")
        if step % 16 == 0:
            add_note(base_raw, st, root_hz * 4.0, 1.5, 0.28, "bell")
        if step % 8 == 0 and track_key != "ending":
            add_note(base_raw, st, root_hz, 0.38, 0.3, "taiko")

    base_loop = overlap_loop(base_raw, loop_n)

    if not has_combat:
        return base_loop, None

    # Combat stem: synchronous driving taiko, sub-bass pulse, sharp metallic hats & counter-arp
    combat_raw = np.zeros(total_n, dtype=np.float64)
    for step in range(32):
        st = step * eighth
        if step % 4 == 0 or step in (6, 14, 22, 28, 30):
            add_note(combat_raw, st, root_hz, 0.36, 0.72, "taiko")
        if step % 2 == 1 or step % 4 == 2:
            add_note(combat_raw, st, 0.0, 0.12, 0.4, "hat")
        if step % 4 == 2:
            deg = scale_semis[(step + 2) % len(scale_semis)]
            add_note(combat_raw, st, root_hz * 1.0 * (2.0 ** (deg / 12.0)), 0.45, 0.48, "bass")
        if step % 2 == 0:
            deg = scale_semis[(step * 3 + 1) % len(scale_semis)]
            add_note(combat_raw, st, root_hz * 4.0 * (2.0 ** (deg / 12.0)), 0.38, 0.28, "metal")
        if step % 8 == 4:
            add_note(combat_raw, st, root_hz * 3.0, 0.55, 0.32, "bell")

    combat_loop = overlap_loop(combat_raw, loop_n)
    return base_loop, combat_loop


def synth_ambience(biome: str) -> np.ndarray:
    sr = SR_BGM
    loop_sec = 8.0
    loop_n = int(sr * loop_sec)
    total_n = loop_n + int(1.0 * sr)
    rng = seeded_rng(f"amb:{biome}")
    noise = rng.standard_normal(total_n)
    t = np.arange(loop_n, dtype=np.float64) / sr

    if biome == "dojo":
        wind = fft_band_filter(noise, sr, 240, 1200)
        swirl = 0.55 + 0.45 * np.sin(2.0 * np.pi * t / loop_sec)
        bed = wind[:loop_n] * swirl * 0.45
        chime_raw = np.zeros(total_n)
        for pos, freq in [(1.2, 1174.66), (4.4, 1567.98), (6.5, 880.0)]:
            i0 = int(pos * sr)
            tt = np.arange(int(1.2 * sr)) / sr
            chime_raw[i0 : i0 + len(tt)] += modal_ring(tt, freq, chime_partials()) * 0.28
        return bed + overlap_loop(chime_raw, loop_n)

    if biome == "deepsea":
        hull = fft_band_filter(noise, sr, 40, 260)
        swell = 0.65 + 0.35 * np.sin(2.0 * np.pi * 2.0 * t / loop_sec)
        bed = hull[:loop_n] * swell * 0.75 + 0.14 * np.sin(2.0 * np.pi * 52.0 * t)
        sonar = np.zeros(total_n)
        for pos in (1.5, 5.5):
            i0 = int(pos * sr)
            tt = np.arange(int(1.0 * sr)) / sr
            sonar[i0 : i0 + len(tt)] += np.sin(2.0 * np.pi * 1046.5 * tt) * np.exp(-3.8 * tt) * 0.25
        return bed + overlap_loop(sonar, loop_n)

    if biome == "cyber":
        rain = fft_band_filter(noise, sr, 1800, 7200) * 0.32
        hum = 0.18 * np.sin(2.0 * np.pi * 110.0 * t) + 0.08 * np.sin(2.0 * np.pi * 220.0 * t)
        return rain[:loop_n] + hum * (0.7 + 0.3 * np.sin(2.0 * np.pi * t / loop_sec))

    # lava
    rumble = fft_band_filter(noise, sr, 32, 320) * 0.75
    embers = fft_band_filter(rng.standard_normal(total_n), sr, 1900, 6000)
    crackle = np.where(np.abs(embers) > 2.2, embers, 0.0) * 0.35
    return rumble[:loop_n] + crackle[:loop_n]


def synth_voice_cue(cue: str) -> np.ndarray:
    sr = SR_SFX
    dur = 1.05
    n = int(sr * dur)
    t = np.arange(n, dtype=np.float64) / sr
    rng = seeded_rng(f"voice:{cue}")
    noise = rng.standard_normal(n)

    if cue == "boss_entrance":
        horn = (np.sin(2.0 * np.pi * 110.0 * t) + 0.55 * np.tanh(2.0 * np.sin(2.0 * np.pi * 165.0 * t))) * np.minimum(1.0, t / 0.08) * np.exp(-1.9 * t)
        gong = modal_ring(t, 220.0, metallic_blade_partials()) * 0.85
        return fade_edges(horn + gong, sr, 5.0, 60.0)
    if cue == "parry_break":
        bell = modal_ring(t, 880.0, metallic_blade_partials()) + 0.7 * modal_ring(t, 1318.5, chime_partials())
        punch = freq_sweep(t, 180.0, 42.0, 0.35) * np.exp(-10.0 * t)
        return fade_edges(bell + punch, sr, 2.0, 40.0)
    if cue == "overdrive_burst":
        sweep = freq_sweep(t, 180.0, 960.0, 0.7) * np.exp(-2.8 * t)
        chord = modal_ring(t, 440.0, chime_partials()) + 0.7 * modal_ring(t, 659.25, chime_partials())
        whoosh = fft_band_filter(noise, sr, 1200, 6200) * np.exp(-4.0 * t) * 0.55
        return fade_edges(sweep * 0.7 + chord + whoosh, sr, 3.0, 50.0)
    if cue == "act_clear":
        sig = (
            modal_ring(t, 587.33, chime_partials())
            + modal_ring(np.maximum(0.0, t - 0.14), 880.0, chime_partials()) * (t >= 0.14)
            + modal_ring(np.maximum(0.0, t - 0.28), 1174.66, chime_partials()) * (t >= 0.28)
        )
        return fade_edges(sig, sr, 3.0, 60.0)
    if cue == "ally_down":
        klaxon = freq_sweep(t, 620.0, 220.0, 0.45) * np.exp(-3.2 * t)
        thud = freq_sweep(t, 140.0, 38.0, 0.35) * np.exp(-8.0 * t)
        return fade_edges(klaxon * 0.75 + thud, sr, 2.0, 40.0)
    # ally_revived
    sig = modal_ring(t, 440.0, chime_partials()) + 0.8 * modal_ring(np.maximum(0.0, t - 0.1), 659.25, chime_partials()) * (t >= 0.1)
    shimmer = fft_band_filter(noise, sr, 2400, 7800) * np.exp(-5.0 * t) * 0.35
    return fade_edges(sig + shimmer, sr, 3.0, 50.0)


ALL_SFX = [
    "uiMove", "uiClick", "slash", "hit", "heavyHit", "block", "shoot", "rail",
    "explosion", "dash", "cast", "break", "guardBreak", "countdown", "go",
    "ko", "win", "lose", "hazard", "heal", "teleport", "shieldUp", "charge",
    "jump", "airJump", "land", "landHeavy", "launch", "slam",
    "parry", "crit", "overdrive", "burst", "grab", "tech",
    "parryCue", "hazardCue", "staggerBreak", "heavySlash", "gunfire", "impactHit",
]

BGM_SPECS = [
    ("bgm_hangar", 92.0, 146.83, [0, 3, 5, 7, 10], False),
    ("bgm_act1_dojo", 122.0, 146.83, [0, 3, 5, 7, 10], True),
    ("bgm_act2_deepsea", 126.0, 130.81, [0, 3, 5, 7, 10], True),
    ("bgm_act3_cyber", 136.0, 164.81, [0, 3, 5, 7, 10], True),
    ("bgm_act4_lava", 138.0, 138.59, [0, 1, 5, 7, 8], True),
    ("bgm_boss", 144.0, 146.83, [0, 1, 5, 7, 10], True),
    ("bgm_boss_primordial", 160.0, 146.83, [0, 2, 5, 7, 9], True),
    ("bgm_ending", 88.0, 146.83, [0, 2, 4, 7, 9], False),
]

AMBIENCE_BIOMES = ["dojo", "deepsea", "cyber", "lava"]

VOICE_CUES = [
    "boss_entrance", "parry_break", "overdrive_burst",
    "act_clear", "ally_down", "ally_revived",
]


def main() -> None:
    for sfx in ALL_SFX:
        write_wav_mono(AUDIO_ROOT / "sfx" / f"{sfx}.wav", synth_sfx(sfx), SR_SFX, peak_db=-1.2)
    print(f"Generated {len(ALL_SFX)} SFX cues -> {AUDIO_ROOT / 'sfx'}")

    bgm_count = 0
    for key, bpm, root, scale, has_combat in BGM_SPECS:
        base, combat = synth_bgm_pair(key, bpm, root, scale, has_combat)
        write_wav_mono(AUDIO_ROOT / "bgm" / f"{key}_base.wav", base, SR_BGM, peak_db=-2.5)
        bgm_count += 1
        if combat is not None:
            write_wav_mono(AUDIO_ROOT / "bgm" / f"{key}_combat.wav", combat, SR_BGM, peak_db=-2.5)
            bgm_count += 1
    print(f"Generated {bgm_count} BGM stems -> {AUDIO_ROOT / 'bgm'}")

    for biome in AMBIENCE_BIOMES:
        write_wav_mono(AUDIO_ROOT / "ambience" / f"amb_{biome}.wav", synth_ambience(biome), SR_BGM, peak_db=-6.0)
    print(f"Generated {len(AMBIENCE_BIOMES)} ambience beds -> {AUDIO_ROOT / 'ambience'}")

    for cue in VOICE_CUES:
        write_wav_mono(AUDIO_ROOT / "voice" / f"{cue}.wav", synth_voice_cue(cue), SR_SFX, peak_db=-1.5)
    print(f"Generated {len(VOICE_CUES)} voice stingers -> {AUDIO_ROOT / 'voice'}")


if __name__ == "__main__":
    main()
