"""Render the videos of a list, with their board sounds, into videos/.
    python tools/make.py list.tsv
Each line of list.tsv: chess|draughts TAB game id TAB theme TAB title      (themes: wood blue red green purple teal)
A finished game goes to used.txt so it is never made twice; a video that already exists is skipped."""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NPX = shutil.which("npx") or "npx"
THEMES = ("wood", "blue", "red", "green", "purple", "teal")


def run(*cmd):
    return subprocess.run([str(c) for c in cmd], cwd=ROOT, stdin=subprocess.DEVNULL).returncode == 0


out, tmp = ROOT / "videos", ROOT / "tmp"
out.mkdir(exist_ok=True)
tmp.mkdir(exist_ok=True)
bad = 0
for line in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines():
    if not line.strip():
        continue
    kind, gid, theme, title = (x.strip() for x in line.split("\t"))
    game = ROOT / "public" / "games" / f"{gid}.json"
    if kind not in ("chess", "draughts") or theme not in THEMES or not game.is_file():
        print("BAD LINE (kind, theme or game id):", line)
        bad += 1
        continue
    final = out / (re.sub(r'[\\/:*?"<>|]', "", title) + ".mp4")
    if final.exists():
        print("already made:", final.name)
        continue
    props = tmp / f"{gid}.props.json"  # a file, not inline JSON: works in every shell
    props.write_text(json.dumps({"file": f"games/{gid}.json", "theme": theme}))
    raw, wav, done = tmp / f"{gid}.mp4", tmp / f"{gid}.wav", tmp / f"{gid}.done.mp4"
    print("rendering:", title, flush=True)
    if run(NPX, "remotion", "render", "src/index.tsx", kind, raw, f"--props={props}", "--log=error") \
            and run(sys.executable, "tools/sfx.py", kind, game, wav) \
            and run(NPX, "remotion", "ffmpeg", "-v", "error", "-y", "-i", raw, "-i", wav, "-map", "0:v", "-map", "1:a",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", done):
        done.replace(final)
        raw.unlink()
        wav.unlink()
        with open(ROOT / "used.txt", "a") as f:
            f.write(gid + "\n")
        print("done:", final, flush=True)
    else:
        print("FAILED:", title)
        bad += 1
sys.exit(1 if bad else 0)
