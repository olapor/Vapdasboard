"""Efectos y músicas incluidos. Todo es síntesis propia: no hay ninguna grabación ni muestra de terceros.

Uso, desde apps/web:  python3 scripts/sonidos/generar.py   (necesita numpy y ffmpeg)
"""

import pathlib
import subprocess
import wave

import numpy as np

R = 44100
OUT = pathlib.Path(__file__).resolve().parents[2] / "public" / "sonidos"
rng = np.random.default_rng(7)


def t(seconds):
    return np.arange(int(seconds * R)) / R


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def band(x, low=0.0, high=None, order=4):
    """Filtro por espectro, de fase cero."""
    f = np.fft.rfftfreq(len(x), 1 / R)
    g = np.ones_like(f)
    if high:
        g /= np.sqrt(1 + (f / high) ** (2 * order))
    if low:
        g *= (f / low) ** order / np.sqrt(1 + (f / low) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x) * g, len(x))


def noise(seconds):
    return rng.standard_normal(int(seconds * R))


def sweep(freq):
    """Onda cuya frecuencia cambia muestra a muestra."""
    return np.sin(2 * np.pi * np.cumsum(freq) / R)


def fade(x, start=0.002, end=0.01):
    a, b = int(start * R), int(end * R)
    y = x.copy()
    y[:a] *= np.linspace(0, 1, a)
    y[-b:] *= np.linspace(1, 0, b)
    return y


def room(x, seconds=0.8, amount=0.2):
    """Reverberación de una sala pequeña, distinta en cada oído."""
    n = len(x) + int(seconds * R)
    out = []
    for _ in range(2):
        tail = noise(seconds) * np.exp(-t(seconds) * 6 / seconds)
        wet = np.fft.irfft(np.fft.rfft(x, n * 2) * np.fft.rfft(band(tail, 200, 5000), n * 2))[:n]
        wet /= max(np.abs(wet).max(), 1e-9)
        out.append(np.pad(x, (0, n - len(x))) + wet * amount * np.abs(x).max())
    return np.stack(out, 1)


def save(name, x, bitrate="96k", loudness=None):
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    gain = 0.85 / np.abs(x).max()
    if loudness:
        # Todas las músicas al mismo nivel, y por debajo del de una voz.
        gain = min(gain, loudness / np.sqrt(np.mean(x**2)))
    x = x * gain
    wav = OUT / f"{name}.wav"
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(R)
        w.writeframes((x * 32767).astype("<i2").tobytes())
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", wav, "-map_metadata", "-1", "-c:a", "libmp3lame",
         "-b:a", bitrate, OUT / f"{name}.mp3"],
        check=True,
    )
    wav.unlink()


# --- Efectos -----------------------------------------------------------------


def whoosh():
    d = 0.75
    x = t(d)
    blocks = []
    # El centro del ruido sube y baja: es lo que se oye pasar.
    for index, (lo, hi) in enumerate([(150, 500), (400, 1200), (900, 2600), (2000, 6000)]):
        center = 0.2 + 0.07 * index
        blocks.append(band(noise(d), lo, hi) * np.exp(-(((x - center - 0.06) / 0.13) ** 2)))
    y = fade(sum(blocks), 0.02, 0.05)
    pan = np.clip(x / d, 0, 1)
    return np.stack([y * np.sqrt(1 - pan * 0.8), y * np.sqrt(0.2 + pan * 0.8)], 1)


def pop():
    x = t(0.14)
    return fade(sweep(280 + 620 * np.exp(-x * 45)) * np.exp(-x * 32), 0.001)


def click():
    x = t(0.05)
    y = band(noise(0.05), 1800, 9000) * np.exp(-x * 260) + 0.5 * np.sin(2 * np.pi * 2100 * x) * np.exp(-x * 190)
    return fade(y, 0.0004)


def impact():
    x = t(1.5)
    boom = sweep(38 + 110 * np.exp(-x * 16)) * np.exp(-x * 3.2)
    crack = band(noise(1.5), 300, 3500) * np.exp(-x * 26) * 0.7
    return room(np.tanh((boom + crack) * 1.8), 1.0, 0.25)


def bell():
    x = t(2.4)
    parts = [(0.5, 0.5, 1.2), (1, 1, 1.6), (1.19, 0.5, 2.2), (1.5, 0.35, 2.6), (2, 0.6, 2.8), (2.74, 0.3, 4), (3.76, 0.2, 6)]
    return room(fade(sum(a * np.sin(2 * np.pi * 660 * r * x) * np.exp(-x * k) for r, a, k in parts), 0.001, 0.2), 0.9, 0.15)


def ding():
    y = np.zeros(int(1.3 * R))
    for start, note in ((0, 79), (0.13, 84)):
        x = t(1.3 - start)
        tone = (np.sin(2 * np.pi * hz(note) * x) + 0.25 * np.sin(4 * np.pi * hz(note) * x)) * np.exp(-x * 5)
        y[len(y) - len(tone):] += fade(tone, 0.002, 0.05)
    return y


def applause():
    d = 3.6
    out = np.zeros((int(d * R), 2))
    for _ in range(1300):
        at = rng.random() * (d - 0.1)
        # Empieza y termina con menos gente.
        if rng.random() > min(1, at / 0.35, (d - 0.1 - at) / 1.4):
            continue
        x = t(0.035)
        tone = rng.uniform(900, 2300)
        clap = band(noise(0.035), tone * 0.6, tone * 1.9, 2) * np.exp(-x * rng.uniform(110, 230))
        pan, loud, i = rng.random(), rng.uniform(0.2, 1), int(at * R)
        out[i : i + len(x), 0] += clap * loud * (1 - pan * 0.7)
        out[i : i + len(x), 1] += clap * loud * (0.3 + pan * 0.7)
    wet = room(out.mean(1), 0.5, 0.35)[: len(out)]
    return np.tanh((out + wet * 0.6) / np.abs(out).max() * 1.6)


def riser():
    d = 2.6
    x = t(d)
    p = x / d
    y = band(noise(d), 500, 7000) * p**2.6 * 0.55
    for r in (1, 1.005, 1.5):
        y += sweep(110 * r * 2 ** (p * 2.6)) * p**1.7 * 0.25
    return fade(y, 0.05, 0.03)


def shutter():
    y = np.zeros(int(0.32 * R))
    for at, loud, low in ((0, 1, 1500), (0.045, 0.5, 2600), (0.15, 0.8, 1100)):
        x = t(0.05)
        i = int(at * R)
        y[i : i + len(x)] += band(noise(0.05), low, low * 4) * np.exp(-x * 130) * loud
    return fade(y, 0.0005)


def success():
    y = np.zeros(int(1.5 * R))
    for index, note in enumerate((72, 76, 79, 84)):
        x = t(1.5 - index * 0.09)
        tone = sum(np.sin(2 * np.pi * hz(note) * k * x) / k**2 for k in (1, 2, 3)) * np.exp(-x * 4)
        y[len(y) - len(tone):] += fade(tone, 0.003, 0.1)
    return room(y, 0.6, 0.12)


def error():
    y = np.zeros(int(0.55 * R))
    for at, f in ((0, 185), (0.2, 139)):
        x = t(0.24)
        tone = sum(np.sin(2 * np.pi * f * k * x) / k for k in (1, 3, 5, 7)) * np.exp(-x * 5)
        i = int(at * R)
        y[i : i + len(x)] += fade(tone, 0.004, 0.04)
    return band(y, 80, 2600)


def drumroll():
    d = 2.6
    y = np.zeros(int((d + 1.2) * R))
    at, side = 0.0, 0
    while at < d:
        x = t(0.12)
        hit = band(noise(0.12), 700, 6500) * np.exp(-x * 38) * 0.6 + np.sin(2 * np.pi * 185 * x) * np.exp(-x * 34)
        i = int(at * R)
        y[i : i + len(x)] += hit * (0.25 + 0.6 * at / d) * (1 if side % 2 else 0.85)
        at += 0.043 + rng.uniform(-0.002, 0.002)
        side += 1
    x = t(1.2)
    crash = band(noise(1.2), 3000, 13000) * np.exp(-x * 3.4) * 0.8 + sweep(45 + 80 * np.exp(-x * 20)) * np.exp(-x * 6)
    y[int(d * R) : int(d * R) + len(x)] += crash * 1.1
    return fade(y, 0.01, 0.1)


def swish():
    """Paso corto, para textos que entran deslizándose."""
    x = t(0.3)
    return fade(band(noise(0.3), 1800, 8000, 2) * np.exp(-(((x - 0.11) / 0.055) ** 2)), 0.01, 0.03)


# --- Música ------------------------------------------------------------------


class Track:
    def __init__(self, bpm, bars, tail=1.6):
        self.beat = 60 / bpm
        self.length = bars * 4 * self.beat
        self.out = np.zeros((int((self.length + tail) * R), 2))

    def put(self, x, beats, loud=1.0, pan=0.5):
        i = int(beats * self.beat * R)
        x = x[: max(0, len(self.out) - i)]
        self.out[i : i + len(x), 0] += x * loud * np.cos(pan * np.pi / 2) * 1.2
        self.out[i : i + len(x), 1] += x * loud * np.sin(pan * np.pi / 2) * 1.2

    def master(self, drive=1.2):
        x = np.tanh(self.out / np.abs(self.out).max() * drive * 1.6)
        n = int(1.5 * R)
        x[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
        return x


def kick(deep=48):
    x = t(0.36)
    return fade(sweep(deep + 120 * np.exp(-x * 34)) * np.exp(-x * 9), 0.001, 0.03)


def snare(tone=190):
    x = t(0.24)
    return band(noise(0.24), 900, 8000) * np.exp(-x * 19) * 0.7 + np.sin(2 * np.pi * tone * x) * np.exp(-x * 28) * 0.5


def clap():
    x = t(0.25)
    env = sum(np.where(x >= d, np.exp(-(x - d) * k), 0) for d, k in ((0, 160), (0.011, 160), (0.022, 22)))
    return band(noise(0.25), 900, 5200) * env * 0.6


def hat(open_=False):
    d = 0.22 if open_ else 0.05
    return fade(band(noise(d), 7500) * np.exp(-t(d) * (16 if open_ else 80)), 0.0005, 0.01) * 0.5


def pluck(note, seconds=0.9, bright=5, decay=5.0):
    """Cuerda punteada: los agudos se apagan antes que los graves."""
    x = t(seconds)
    f = hz(note)
    y = sum(np.sin(2 * np.pi * f * k * (1 + 0.0002 * k * k) * x) / k**1.2 * np.exp(-x * decay * (0.6 + 0.4 * k)) for k in range(1, bright + 1))
    return fade(y, 0.002, 0.05)


def pad(notes, seconds, cut=1400):
    x = t(seconds)
    env = np.minimum(1, x / 0.6) * np.minimum(1, (seconds - x) / 0.8)
    y = sum(
        np.sin(2 * np.pi * hz(note + d) * k * x + k * d * 40) / k**1.7
        for note in notes for d in (-0.07, 0.06) for k in range(1, 7)
    )
    return band(y, 0, cut, 2) * env


def bass(note, seconds, grit=1.0):
    x = t(seconds)
    y = np.sin(2 * np.pi * hz(note) * x) + 0.35 * np.sin(4 * np.pi * hz(note) * x)
    return fade(np.tanh(y * grit) * np.exp(-x * 2.2), 0.005, 0.04)


def keys(note, seconds):
    """Piano eléctrico, por modulación de frecuencia."""
    x = t(seconds)
    f = hz(note)
    y = np.sin(2 * np.pi * f * x + 1.6 * np.exp(-x * 6) * np.sin(2 * np.pi * f * 2 * x)) * np.exp(-x * 1.9)
    return fade(y * (1 + 0.12 * np.sin(2 * np.pi * 4.5 * x)), 0.004, 0.08)


def verano():
    """Pop alegre a 116: rasgueo, palmas y melodía."""
    s = Track(116, 16)
    chords = [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]]
    tune = [(0, 79), (0.75, 76), (1.5, 74), (2, 72), (3, 74), (3.5, 76)], [(0, 74), (0.75, 71), (1.5, 74), (2.5, 79)], [(0, 76), (0.75, 72), (1.5, 76), (2, 81), (3, 79)], [(0, 77), (1, 76), (1.5, 74), (2, 72), (3, 74)]
    for bar in range(16):
        c, b = chords[bar % 4], bar * 4
        for q, loud in ((0, 1), (1, 0.6), (1.5, 0.75), (2.5, 0.8), (3, 0.6), (3.5, 0.7)):
            for i, note in enumerate(c):
                s.put(pluck(note, 0.6, 4, 7), b + q + i * 0.018, loud * 0.17, 0.3)
        if bar >= 2:
            for q in (0, 1.5, 2, 3.5):
                s.put(bass(c[0] - 24, 0.4, 1.4), b + q, 0.34)
            for q in range(4):
                s.put(kick(), b + q, 0.6)
                s.put(hat(), b + q + 0.5, 0.35, 0.65)
            for q in (1, 3):
                s.put(clap(), b + q, 0.55, 0.45)
        if bar >= 4 and bar % 8 != 7:
            for q, note in tune[bar % 4]:
                for echo, g in ((0, 1), (0.75, 0.3)):
                    s.put(pluck(note, 0.8, 3, 4.5), b + q + echo, 0.26 * g, 0.65 - echo * 0.4)
    return s.master()


def relax():
    """Ritmo tranquilo a 78: piano eléctrico y batería con balanceo."""
    s = Track(78, 11, 2)
    chords = [[50, 57, 60, 65, 64], [43, 55, 59, 65, 64], [48, 55, 59, 64, 67], [45, 55, 60, 64, 67]]
    for bar in range(11):
        c, b = chords[bar % 4], bar * 4
        for q, loud, d in ((0, 1, 2.2), (2.62, 0.6, 1.1)):
            for i, note in enumerate(c[1:]):
                s.put(keys(note, d), b + q + i * 0.02, 0.16 * loud, 0.35 + 0.1 * i)
        s.put(bass(c[0] - 12, 1.1), b, 0.42)
        s.put(bass(c[0] - 12, 0.6), b + 2.62, 0.32)
        if bar >= 1:
            for q in (0, 2.62):
                s.put(kick(44), b + q, 0.65)
            for q in (1, 3):
                s.put(snare(170), b + q, 0.36)
            for q in range(8):
                s.put(hat(), b + q * 0.5 + (0.12 if q % 2 else 0), 0.2 + 0.1 * (q % 2), 0.6)
        if bar >= 3 and bar % 2:
            for q, k in ((0.5, 4), (1.12, 3), (2, 2), (3.12, 3)):
                s.put(keys(c[k] + 12, 0.9), b + q, 0.13, 0.7)
    # Un siseo de fondo muy leve, como el de una cinta.
    s.out += band(rng.standard_normal(len(s.out)), 1500, 6000)[:, None] * 0.004
    return s.master(1.0)


def impulso():
    """Corporativa y optimista a 104: arpegio, cuerdas y bombo."""
    s = Track(104, 14)
    chords = [[57, 61, 64, 69], [52, 56, 59, 64], [54, 57, 61, 66], [50, 54, 57, 62]]
    for bar in range(14):
        c, b = chords[bar % 4], bar * 4
        s.put(pad(c, 4 * s.beat + 0.7), b, 0.05 if bar < 4 else 0.07)
        for q in range(8):
            note = c[[0, 2, 1, 3, 2, 1, 3, 2][q]] + 12
            s.put(pluck(note, 0.7, 4, 5), b + q / 2, 0.22, 0.25 + 0.07 * q)
        if bar >= 2:
            for q in range(8):
                s.put(bass(c[0] - 12, 0.26), b + q / 2, 0.24)
            for q in range(4):
                s.put(kick(), b + q, 0.45)
        if bar >= 4:
            for q in (1, 3):
                s.put(clap(), b + q, 0.42)
            for q in range(4):
                s.put(hat(q == 3), b + q + 0.5, 0.3, 0.6)
        if bar >= 6:
            s.put(pluck(c[3] + 12, 1.6, 3, 2), b, 0.3, 0.55)
            s.put(pluck(c[2] + 12, 1.2, 3, 2), b + 2.5, 0.24, 0.55)
    return s.master()


def cine():
    """Ambiente amplio y lento, sin batería hasta el final."""
    s = Track(66, 9, 3)
    chords = [[38, 50, 57, 62, 65], [46, 50, 58, 62, 65], [41, 53, 57, 60, 65], [36, 52, 55, 60, 64]]
    for bar in range(9):
        c, b = chords[bar % 4], bar * 4
        s.put(pad(c, 4 * s.beat + 1.6, 700 + 130 * bar), b, 0.06 + 0.006 * bar)
        s.put(pad([n + 12 for n in c[2:]], 4 * s.beat + 1.2, 2200), b, 0.018 + 0.004 * bar, 0.6)
        for q, k in ((0, 4), (1.5, 3), (3, 2)):
            for echo, g in ((0, 1), (0.75, 0.45), (1.5, 0.2)):
                s.put(keys(c[k] + 12, 2.4), b + q + echo, 0.12 * g, 0.3 + echo * 0.3)
        if bar >= 4:
            for q in (0, 0.5):
                s.put(kick(36), b + q, 0.75 if q == 0 else 0.4)
        if bar >= 6:
            s.put(kick(40), b + 2, 0.6)
            s.put(kick(40), b + 3.5, 0.5)
    return s.master(1.0)


def noche():
    """Electrónica a 122 para montajes rápidos."""
    s = Track(122, 16)
    chords = [[45, 57, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 55, 59, 62]]
    for bar in range(16):
        c, b = chords[(bar // 2) % 4], bar * 4
        pause = bar in (7, 15)
        for q in range(16):
            x = t(0.16)
            f = hz(c[0] - (0 if q % 4 == 3 else 12))
            saw = sum(np.sin(2 * np.pi * f * k * x) / k for k in range(1, 9)) * np.exp(-x * 13)
            if q % 4:
                s.put(fade(band(saw, 0, 500 + 90 * bar, 2), 0.003, 0.02), b + q / 4, 0.3)
        if not pause:
            for q in range(4):
                s.put(kick(50), b + q, 0.75)
        if bar >= 2:
            for q in range(4):
                s.put(hat(True), b + q + 0.5, 0.3, 0.6)
            for q in (1, 3):
                s.put(clap(), b + q, 0.45)
        if bar >= 4:
            for q in (0, 0.75, 1.5, 2.25, 3):
                for note in c[1:]:
                    x = t(0.3)
                    f = hz(note + 12)
                    stab = sum(np.sin(2 * np.pi * f * (1 + d) * k * x) / k for d in (-0.004, 0.004) for k in range(1, 7)) * np.exp(-x * 9)
                    s.put(fade(band(stab, 200, 3200, 2), 0.004, 0.03), b + q, 0.07, 0.35 + 0.1 * q)
        if bar % 8 == 7:
            rise = band(noise(4 * s.beat), 800, 8000) * (t(4 * s.beat) / (4 * s.beat)) ** 2
            s.put(rise, b, 0.12)
    return s.master(1.3)


EFFECTS = {
    "whoosh": whoosh, "swish": swish, "pop": pop, "click": click, "ding": ding, "campana": bell,
    "golpe": impact, "subida": riser, "aplausos": applause, "redoble": drumroll, "camara": shutter,
    "acierto": success, "error": error,
}
MUSIC = {"verano": verano, "relax": relax, "impulso": impulso, "cine": cine, "noche": noche}

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, make in EFFECTS.items():
        save(name, make())
    for name, make in MUSIC.items():
        save(name, make(), "112k", 0.12)
    print(sum(f.stat().st_size for f in OUT.glob("*.mp3")) // 1024, "KB")
