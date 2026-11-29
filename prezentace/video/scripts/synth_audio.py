"""Vlastní hudba a atmosféra pro cinematic video (žádná licence třetí strany).

  python prezentace/video/scripts/synth_audio.py

Výstup do prezentace/video/public/audio/:
  music.wav     ambientní plocha 75 BPM v D dur, začíná v 12,0 s (titul), akordy se mění na začátcích kapitol
  breath.wav    cold open: dech a přístroj PAP (0–14 s)
Časování odpovídá src/timeline.ts (1 doba = 0,8 s = 24 snímků při 30 fps).
"""
import os
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile

SR = 48000
BEAT = 0.8
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "audio")
rng = np.random.default_rng(7)  # deterministické


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def lp(x, hz, order=2):
    return sosfilt(butter(order, hz, "low", fs=SR, output="sos"), x)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], "band", fs=SR, output="sos"), x)


def reverb(x, secs=3.2, mix=0.35):
    n = int(secs * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal((2, n)) * np.exp(-t / (secs / 6.5))
    ir = np.stack([lp(ir[0], 6000), lp(ir[1], 5200)])
    ir /= np.abs(ir).sum(axis=1, keepdims=True) ** 0.5 * 20
    wet = np.stack([fftconvolve(x[0], ir[0])[: x.shape[1]], fftconvolve(x[1], ir[1])[: x.shape[1]]])
    wet *= np.abs(x).max() / (np.abs(wet).max() + 1e-9)
    return x * (1 - mix) + wet * mix


TOTAL = 170.0
N = int(TOTAL * SR)
t_all = np.arange(N) / SR

# --- akordy: (začátek v dobách od 0, midi tóny) -----------------------------------
D, Bm, G, A, Em, Fsm = (
    [50, 57, 61, 64, 66, 69],  # Dmaj9 (D A C# E F# A)
    [47, 54, 61, 62, 66, 69],  # Bm11
    [43, 55, 59, 62, 66, 69],  # Gmaj7
    [45, 57, 59, 62, 64, 69],  # Asus4/A
    [40, 55, 59, 62, 66, 71],  # Em9
    [42, 54, 57, 61, 64, 69],  # F#m7
)
# kapitoly začínají na dobách 15 (titul), 25, 56, 87, 112, 131, 163, 182, 198 (závěr)
CHORDS = [
    (15, D), (25, Bm), (40.5, G), (56, Em), (71.5, A), (87, D), (99.5, Fsm),
    (112, G), (122, A), (131, Bm), (147, G), (163, Em), (172.5, A), (182, Fsm), (190, G), (198, D),
]
END_BEAT = TOTAL / BEAT


def chord_at(b):
    cur = CHORDS[0][1]
    for s, c in CHORDS:
        if b >= s:
            cur = c
    return cur


music = np.zeros((2, N))

# --- pad: rozladěné trojúhelníky, pomalé náběhy a prolnutí mezi akordy -------------
for i, (sb, notes) in enumerate(CHORDS):
    eb = CHORDS[i + 1][0] if i + 1 < len(CHORDS) else END_BEAT
    s, e = sb * BEAT, min(eb * BEAT + 1.6, TOTAL)  # přesah 1,6 s = crossfade
    if i == len(CHORDS) - 1:
        e = TOTAL
    idx = slice(int(s * SR), int(e * SR))
    t = t_all[idx] - s
    dur = e - s
    env = np.minimum(1, t / 1.8) * np.minimum(1, (dur - t) / 1.6).clip(0)
    if i == len(CHORDS) - 1:
        env = np.minimum(1, t / 1.2) * np.exp(-np.maximum(0, t - 4.0) / 3.0)
    for ch in (0, 1):
        sig = np.zeros_like(t)
        for k, n in enumerate(notes):
            f = midi(n + 12 if k == 0 else n)
            for det in (-0.07, 0.07):
                ph = 2 * np.pi * f * (1 + det / 100 * (1 if ch else -1)) * t + k
                sig += (2 / np.pi) * np.arcsin(np.sin(ph)) * (0.55 if k else 0.4)
        sig = lp(sig, 1500 + 400 * ch)
        music[ch, idx] += sig * env * 0.05

# --- sub: kořen akordu, sinus ---------------------------------------------------------
for i, (sb, notes) in enumerate(CHORDS):
    eb = CHORDS[i + 1][0] if i + 1 < len(CHORDS) else END_BEAT
    s, e = sb * BEAT, min(eb * BEAT + 0.4, TOTAL)
    idx = slice(int(s * SR), int(e * SR))
    t = t_all[idx] - s
    env = np.minimum(1, t / 0.6) * np.minimum(1, (e - s - t) / 0.4).clip(0)
    if i == len(CHORDS) - 1:
        env *= np.exp(-t / 5)
    sub = np.sin(2 * np.pi * midi(notes[0] - 12 if notes[0] > 45 else notes[0]) * t) * env * 0.11
    music[:, idx] += sub

# --- arpeggio: jemné „zvonkové“ tóny na osminy, hustota roste s kapitolami ---------
PATTERN = [0, 2, 4, 3, 5, 3, 4, 2]


def bell(f, dur=1.4):
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) + 0.28 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 6) + 0.12 * np.sin(2 * np.pi * 3.01 * f * t) * np.exp(-t * 9)
    return s * np.exp(-t * 3.2) * np.minimum(1, t / 0.004)


eighth = 0
b = 17.0  # arpeggio od 2. taktu titulu
while b < 198:
    notes = chord_at(b)
    deg = PATTERN[eighth % 8]
    n = notes[1:][deg % 5] + 12
    on_beat = eighth % 2 == 0
    # řidší v cold-ish části a pod schématem, plnější v léčbě a výzkumu
    density = 1.0 if 25 <= b < 182 else 0.5
    skip = (not on_beat) and density < 1
    if not skip:
        vel = (0.075 if on_beat else 0.05) * (0.9 + 0.2 * ((eighth * 37) % 11) / 11)
        x = bell(midi(n)) * vel
        s0 = int(b * BEAT * SR)
        e0 = min(N, s0 + len(x))
        pan = 0.5 + 0.3 * np.sin(eighth * 0.9)
        music[0, s0:e0] += x[: e0 - s0] * (1 - pan) * 1.4
        music[1, s0:e0] += x[: e0 - s0] * pan * 1.4
    eighth += 1
    b += 0.5

# --- tlukot: velmi tichý dvojitý puls („srdce“) na první dobu taktu v kapitolách 5–6 --
for bb in range(131, 182, 4):
    for off, amp in ((0, 1.0), (0.32, 0.6)):
        s0 = int((bb + off) * BEAT * SR)
        n = int(0.35 * SR)
        t = np.arange(n) / SR
        k = np.sin(2 * np.pi * (52 + 30 * np.exp(-t * 30)) * t) * np.exp(-t * 14) * 0.09 * amp
        music[:, s0:s0 + n] += k

music = reverb(music, 3.4, 0.38)
music[:, : int(12.0 * SR)] = 0  # hudba až od titulu
fade_in = slice(int(12.0 * SR), int(13.2 * SR))
music[:, fade_in] *= np.linspace(0, 1, fade_in.stop - fade_in.start)
music[:, -int(1.0 * SR):] *= np.linspace(1, 0, int(1.0 * SR))
music *= 0.89 / np.abs(music).max()

# --- dech a PAP (cold open) ----------------------------------------------------------
BN = int(14.0 * SR)
tb = np.arange(BN) / SR
noise = rng.standard_normal((2, BN))
# přístroj: tichý motor + proudění vzduchu
motor = (np.sin(2 * np.pi * 118 * tb) * 0.012 + np.sin(2 * np.pi * 236 * tb) * 0.006) * np.ones((2, 1))
air = np.stack([bp(noise[0], 300, 2400), bp(noise[1], 320, 2300)]) * 0.05
# dech: nádech 1,7 s, výdech 2,3 s, pauza 0,6 s (cyklus 4,6 s), nádech zvedá tlak vzduchu
cyc = 4.6
ph = tb % cyc
inh = np.where(ph < 1.7, np.sin(np.pi * ph / 1.7) ** 2, 0)
exh = np.where((ph >= 1.7) & (ph < 4.0), np.clip(np.sin(np.pi * (ph - 1.7) / 2.3), 0, None) ** 1.6, 0)
breath = np.stack([bp(noise[0], 500, 3800) * inh * 0.22 + lp(noise[0], 900) * exh * 0.35,
                   bp(noise[1], 480, 3600) * inh * 0.22 + lp(noise[1], 880) * exh * 0.35])
ambi = motor + air * (0.6 + 0.5 * inh) + breath * 0.5
fade = np.minimum(1, tb / 1.5) * np.clip((14.0 - tb) / 2.0, 0, 1)
ambi *= fade
ambi = reverb(ambi, 1.2, 0.2)
ambi *= 0.5 / np.abs(ambi).max()

os.makedirs(OUT, exist_ok=True)
wavfile.write(os.path.join(OUT, "music.wav"), SR, (music.T * 32767).astype(np.int16))
wavfile.write(os.path.join(OUT, "breath.wav"), SR, (ambi.T * 32767).astype(np.int16))
print("ok", music.shape, ambi.shape)
