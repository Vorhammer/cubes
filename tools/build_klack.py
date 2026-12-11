# Baut klack.mp3, die Klangdatei der Szene: Pappe auf Pappe.
# Quellen: Freesound 487829 und 487831 ("Cardboard_Impact", CC0, gemeinfrei).
# Die Einzelschlaege liegen unveraendert in festen Fenstern von 0,4 s hintereinander;
# die Szene sucht den Anschlag in jedem Fenster selbst und variiert beim Abspielen nur leicht die Tonhoehe.
# Aufruf: python3 tools/build_klack.py   (braucht numpy, curl und ffmpeg)
import numpy as np, wave, subprocess, os, tempfile

SR = 48000
SOURCES = ['487/487829_4763661', '487/487831_4763661']
SLOT = int(0.4 * SR)


def load(path):
    tmp = tempfile.mkdtemp()
    mp3, wav = os.path.join(tmp, 'a.mp3'), os.path.join(tmp, 'a.wav')
    subprocess.run(['curl', '-sS', '-o', mp3, f'https://cdn.freesound.org/previews/{path}-hq.mp3'], check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mp3, '-ac', '1', '-ar', str(SR), wav], check=True)
    w = wave.open(wav)
    return np.frombuffer(w.readframes(w.getnframes()), np.int16) / 32768


def hits(x, gap=0.06, rel=0.3, L=0.35):
    # Einzelschlaege finden: Anschlag ueber 30 % der Spitze, mindestens 60 ms Abstand, voller Ausklang bis zum naechsten
    x = np.concatenate([np.zeros(2400), x, np.zeros(int(L * SR))])
    h = 120
    e = np.sqrt(np.convolve(x ** 2, np.ones(h) / h, 'same'))[::h]
    thr = e.max() * rel
    on = [i * h for i in range(1, len(e)) if e[i] > thr and e[i - 1] <= thr]
    keep = []
    for o in on:
        if not keep or o - keep[-1] > gap * SR:
            keep.append(o)
    out = []
    for k, o in enumerate(keep):
        s = o - int(0.004 * SR)
        end = keep[k + 1] - int(0.004 * SR) if k + 1 < len(keep) else s + int(L * SR)
        y = x[s:min(end, s + int(L * SR))]
        out.append(y / np.abs(y).max())
    return out


allh = sum([hits(load(p)) for p in SOURCES], [])
out = np.zeros(SLOT * len(allh) + SR // 10)
for k, y in enumerate(allh):
    y = y[:SLOT - int(0.02 * SR)].copy()
    fo = int(0.03 * SR)
    y[-fo:] *= np.linspace(1, 0, fo)
    out[k * SLOT + int(0.02 * SR):k * SLOT + int(0.02 * SR) + len(y)] += y * 0.9

wav = 'klack.wav'
w = wave.open(wav, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((np.clip(out, -1, 1) * 32767).astype(np.int16).tobytes()); w.close()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-ar', '44100', '-b:a', '128k', 'klack.mp3'], check=True)
os.remove(wav)
print(len(allh), 'Schlaege in klack.mp3')
