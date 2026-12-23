"""Rebuild Knightfall's offline foley and short musical cues with NumPy and ffmpeg.

Use python3 scripts/audio.py [chess-pieces.mp3]. The optional file is the
HQ preview of "chess pieces.wav" by simone_ds, CC0, freesound.org/s/366065/.
The game and production build use only the checked-in WAV files.

Use python3 scripts/audio.py steps to rebuild only the iPhone app's cues for
correct moves, collected badges and streak fire. They need no recording or network access.
"""
from pathlib import Path
from urllib.request import Request, urlopen
import hashlib
import subprocess
import sys
import wave

import numpy as np

DEST = Path(__file__).resolve().parents[1] / "public/audio"
STEPS = Path(__file__).resolve().parents[1] / "ios/Knightfall/Sounds"
URL = "https://cdn.freesound.org/previews/366/366065_6040409-hq.mp3"
DIGEST = "4ea4585c3a13884cca243660f1fc2796809a2b5f2f02a8921bf21d9bc0f0d187"
RATE = 32000
rng = np.random.default_rng(39)


def clock(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def mix(track, at, sound):
    start = round(at * RATE)
    track[start:start + len(sound)] += sound[:len(track) - start]


def write(name, signal, folder=DEST):
    # Fade to exact zero so multiple rapid taps don't produce boundary clicks.
    signal[:8] *= np.linspace(0, 1, 8)
    signal[-640:] *= np.linspace(1, 0, 640)
    peak = np.max(abs(signal))
    if not 0.02 < peak < 0.94:
        raise ValueError(f"Unexpected peak for {name}: {peak}")
    with wave.open(str(folder / f"{name}.wav"), "wb") as clip:
        clip.setparams((1, 2, RATE, 0, "NONE", "uncompressed"))
        clip.writeframes(np.rint(signal * 32767).astype("<i2").tobytes())


def recording():
    if len(sys.argv) > 1:
        raw = Path(sys.argv[1]).read_bytes()
    else:
        with urlopen(Request(URL, headers={"User-Agent": "Knightfall audio renderer"}), timeout=40) as f:
            raw = f.read()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Recording has changed. Check the source and onset times before cutting.")
    decoded = subprocess.run([
        "ffmpeg", "-v", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(RATE),
        "-af", "highpass=f=95,equalizer=f=360:width_type=q:w=1:g=1.8,lowpass=f=10200",
        "-f", "f32le", "pipe:1",
    ], input=raw, capture_output=True, check=True)
    return np.frombuffer(decoded.stdout, dtype="<f4")


def cut(track, at):
    region = track[round((at - .04) * RATE):round((at + .20) * RATE)]
    onset = np.flatnonzero(abs(region) > .055 * np.max(abs(region)))[0]
    start = onset - round(.001 * RATE)
    hit = region[start:start + round(.155 * RATE)].astype(float)
    hit[:32] *= np.linspace(0, 1, 32)
    hit[-2400:] *= np.cos(np.linspace(0, np.pi / 2, 2400)) ** 2
    # Match the energy of the attack rather than the room tail.
    hit *= min(.108 / np.sqrt(np.mean(hit[:512] ** 2)), .74 / np.max(abs(hit)))
    return hit


def board():
    track = recording()
    moves = [cut(track, at) for at in (2.57, 12.20, 14.47, 8.12, 16.31)]
    for index, hit in enumerate(moves):
        write(f"move{index}", hit.copy())
    # First comes the collision, then the heavier base meets the board.
    for name, at, index in [("take", 18.72, 3), ("take1", 1.14, 1), ("take2", 21.26, 4)]:
        pair = np.zeros_like(clock(.19))
        mix(pair, 0, cut(track, at) * .74)
        mix(pair, .032, moves[index] * 1.04)
        write(name, pair)
    return cut(track, 5.58)


def tine(note, sustain):
    """A soft mallet strike with a short wooden attack and a tuned metal tail."""
    hz = 440 * 2 ** ((note - 69) / 12)
    t = clock(sustain * 6)
    signal = np.zeros_like(t)
    for ratio, gain, decay in ((1, 1, 1), (1.003, .28, .8), (2.01, .33, .52),
                               (3.98, .24, .23), (5.4, .065, .15), (8.91, .04, .08)):
        phase = 2 * np.pi * hz * ratio * (t + .000085 * (1 - np.exp(-t / .009)))
        signal += gain * np.sin(phase) * np.exp(-t / (sustain * decay))
    return (1 - np.exp(-t / .0035)) * signal


def cue(felt, name, length, notes, level, sustain):
    # Pitches are MIDI semitones. The small room is rendered offline.
    track = np.zeros_like(clock(length))
    for at, note, velocity in notes:
        mix(track, at, tine(note, sustain) * velocity)
        mix(track, at, felt * velocity * .48)
    dry = track.copy()
    for at in (.019, .032, .048, .067, .094, .131):
        mix(track, at, dry * .10 * np.exp(-at / .096) * rng.choice([-1, 1]))
    track *= level / np.max(abs(track))
    write(name, track)


def steps():
    # Each correct move in a line starts a step higher than the last.
    STEPS.mkdir(exist_ok=True)
    for index, (low, high) in enumerate([(62, 69), (66, 73), (69, 76)], 1):
        track = np.zeros_like(clock(.46))
        mix(track, 0, tine(low, .062) * .55)
        mix(track, .058, tine(high, .078))
        write(f"step{index}", track * .15 / np.max(abs(track)), STEPS)
    # A badge drops into the tray with a small bright tap. Each one is a step higher.
    for index, note in enumerate((81, 85, 88), 1):
        track = np.zeros_like(clock(.26))
        mix(track, 0, tine(note - 12, .018) * .5)
        mix(track, .012, tine(note, .038))
        write(f"collect{index}", track * .11 / np.max(abs(track)), STEPS)
    # Fire for long streaks. Each level breathes longer, crackles more and adds a high chime.
    air = np.random.default_rng(25)
    for level, (length, notes) in enumerate([(.55, (74,)), (.75, (74, 78)), (1.0, (74, 78, 81))], 1):
        t = clock(length)
        spectrum = np.fft.rfft(air.normal(size=len(t)))
        hz = np.fft.rfftfreq(len(t), 1 / RATE)
        whoosh = np.fft.irfft(spectrum / (1 + (hz / 520) ** 2) * (hz > 110), len(t))
        whoosh *= (1 - np.exp(-t / .05)) * np.exp(-t / (length * .24))
        track = whoosh / np.max(abs(whoosh))
        for at in air.uniform(.05, length * .7, 5 * level):
            snap = air.normal(size=round(.006 * RATE)) * np.exp(-clock(.006) / .0012)
            mix(track, at, snap * air.uniform(.1, .28))
        for step, note in enumerate(notes):
            mix(track, .05 + .07 * step, tine(note, .07) * .3)
        write(f"heat{level}", track * (.12 + .04 * level) / np.max(abs(track)), STEPS)


if __name__ == "__main__":
    if sys.argv[1:] == ["steps"]:
        steps()
        sys.exit()
    DEST.mkdir(exist_ok=True)
    felt = board()
    cue(felt, "miss", .28, [(0, 57, .72), (.064, 52, 1)], .145, .043)
    cue(felt, "check", .23, [(0, 81, 1), (.009, 69, .56)], .102, .039)
    cue(felt, "hint", .34, [(0, 74, 1), (.059, 81, .62)], .128, .056)
    cue(felt, "solved", .64, [(0, 66, .85), (.092, 73, 1), (.099, 57, .63)], .186, .093)

    # Variations on the same D-major phrase. Leave silence before the next board.
    motifs = {
        "ember": [(0, 62), (.093, 66), (.212, 69)],
        "volt": [(0, 69), (.075, 76), (.185, 74)],
        "orbit": [(0, 62), (.118, 69), (.206, 71), (.344, 78)],
        "crown": [(0, 66), (.116, 69), (.252, 74), (.417, 78)],
        "phoenix": [(0, 59), (.092, 66), (.195, 69), (.290, 71), (.436, 78)],
        "prism": [(0, 62), (.080, 66), (.163, 69), (.275, 76), (.384, 78), (.540, 81)],
    }
    for key, phrase in motifs.items():
        notes = [(at, note, .92 if note < 76 else .72) for at, note in phrase]
        notes.extend([(0, 50, .47), (phrase[-1][0], 62, .56), (phrase[-1][0] + .008, 69, .44)])
        cue(felt, key, phrase[-1][0] + .75, notes, .205, .126)
