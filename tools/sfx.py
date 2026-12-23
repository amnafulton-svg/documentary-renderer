"""Original board sounds for a game video, synthesised (no samples): a wooden knock when a piece lands, a heavier one
on a capture, a light tick on check, soft lifts when draughts pieces are taken off, a low chord at the end.
    python sfx.py chess|draughts game.json out.wav
Timing mirrors Chess.tsx / Draughts.tsx."""
import json, sys, wave
import numpy as np

SR, FPS = 48000, 30
rng = np.random.default_rng(7)


def knock(gain=1.0, pitch=1.0, body=1.0):
    n = int(0.16 * SR)
    t = np.arange(n) / SR
    p = pitch * rng.uniform(0.94, 1.06)
    s = (0.55 * np.sin(2 * np.pi * 820 * p * t) * np.exp(-t / 0.018)
         + 0.35 * np.sin(2 * np.pi * 1530 * p * t) * np.exp(-t / 0.010)
         + 0.45 * body * np.sin(2 * np.pi * 190 * p * t) * np.exp(-t / 0.045))
    click = rng.normal(0, 1, n) * np.exp(-t / 0.0025)
    click = np.convolve(click, np.ones(6) / 6, "same")  # soften the transient
    s += 0.5 * click
    s *= np.minimum(1, t / 0.0008)
    return gain * s / np.abs(s).max()


def tick(gain=0.35):
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    return gain * np.sin(2 * np.pi * 2350 * t) * np.exp(-t / 0.02) * np.minimum(1, t / 0.001)


def lift(gain=0.25):
    n = int(0.08 * SR)
    t = np.arange(n) / SR
    s = rng.normal(0, 1, n) * np.exp(-((t - 0.03) / 0.015) ** 2)
    s = np.convolve(s, np.ones(20) / 20, "same")
    return gain * s / np.abs(s).max()


def chord(seconds=4.0, gain=0.22):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    env = np.minimum(1, t / 0.6) * np.exp(-np.maximum(0, t - 0.6) / 1.6)
    s = sum(a * np.sin(2 * np.pi * f * t) for f, a in [(110, 0.5), (164.8, 0.35), (220, 0.3), (277.2, 0.2), (329.6, 0.18)])
    return gain * env * s / 1.5


def main(kind, src, dst):
    g = json.load(open(src))
    plies = g["plies"]
    events = []  # (seconds, sound)
    if kind == "chess":
        INTRO, OUTRO = 2, 150  # as in Chess.tsx
        sp = g.get("speed") or 1
        PLY, SLIDE = (max(2, int(x * sp + 0.5)) for x in (45, 14))
        for k, p in enumerate(plies):
            t = (INTRO + k * PLY + SLIDE) / FPS
            cap = "cap" in p
            events.append((t, knock(1.0 if cap else 0.7, 0.9 if cap else 1.0, 1.4 if cap else 1.0)))
            if p.get("rook"):
                events.append((t + 0.07, knock(0.5, 1.08)))
            if p["san"].endswith("+"):
                events.append((t + 0.05, tick()))
        end = INTRO + PLY * len(plies)
    else:
        INTRO, OUTRO, MOVE, HOP, HOLD, REMOVE = 2, 150, 12, 11, 14, 8  # INTRO as in Draughts.tsx
        sp = g.get("speed") or 1  # paceOf() in Draughts.tsx
        MOVE, HOP, HOLD, REMOVE = (max(2, int(x * sp + 0.5)) for x in (MOVE, HOP, HOLD, REMOVE))
        f = INTRO
        for p in plies:
            hops = len(p["path"]) - 1
            if p["cap"]:
                for h in range(hops):
                    events.append(((f + (h + 1) * HOP) / FPS, knock(0.85, 0.95, 1.2)))
                for j in range(len(p["cap"])):
                    events.append(((f + hops * HOP + 2 + 3 * j) / FPS, lift()))
                if p["promote"]:
                    events.append(((f + hops * HOP + 4) / FPS, tick(0.3)))
                f += hops * HOP + REMOVE + HOLD
            else:
                events.append(((f + MOVE) / FPS, knock(0.7)))
                if p["promote"]:
                    events.append(((f + MOVE + 4) / FPS, tick(0.3)))
                f += MOVE + HOLD
        end = f
    events.append(((end + 8) / FPS, chord()))
    total = int((end + OUTRO) / FPS * SR) + SR
    out = np.zeros(total)
    for t, s in events:
        a = int(t * SR)
        out[a:a + len(s)] += s[: max(0, total - a)]
    out *= 0.5 / max(1e-6, np.abs(out).max())  # peaks at -6 dBFS
    with wave.open(dst, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((out * 32767).astype("<i2").tobytes())
    print(f"{dst}: {len(events)} sounds, {total / SR:.1f} s")


if __name__ == "__main__":
    main(*sys.argv[1:4])
