"""Lidraughts games that make a good video: decisive, not lost on time, never used before, 3:00-3:30 long.
    python tools/pick_draughts.py [--want 10] [--per 30] [player ...]   (no player: today's top blitz players)
Writes public/games/<id>.json and prints one line per game."""
import argparse
import contextlib
import io
import json
import re
import sys
import tempfile
import time
from pathlib import Path

import pdn2json
from common import fit, get, save, used

INTRO, OUTRO, MOVE, HOP, HOLD, REMOVE, FPS = 2, 150, 12, 11, 14, 8, 30  # as in src/Draughts.tsx


def seconds(game, speed):
    mv, hp, hd, rm = (max(2, int(x * speed + 0.5)) for x in (MOVE, HOP, HOLD, REMOVE))
    return (INTRO + OUTRO + sum((len(p["path"]) - 1) * hp + rm + hd if p["cap"] else mv + hd for p in game["plies"])) / FPS


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("users", nargs="*")
    ap.add_argument("--want", type=int, default=10)
    ap.add_argument("--per", type=int, default=30)
    ap.add_argument("--min", type=float, default=180)
    ap.add_argument("--max", type=float, default=209)
    a = ap.parse_args()
    users = a.users or [u["username"] for u in json.loads(get("https://lidraughts.org/player/top/50/blitz",
                                                                "application/vnd.lidraughts.v3+json"))["users"]]
    seen, found = used(), 0
    for u in users:
        mine = 0  # from the top list, at most 3 games of one player: a varied batch
        text = get(f"https://lidraughts.org/api/games/user/{u}?max={a.per}&clocks=true")
        for g in (x for x in re.split(r"\n(?=\[Event )", text) if x.startswith("[Event")):
            tag = lambda k: (re.search(rf'\[{k} "([^"]*)"\]', g) or [None, ""])[1]
            gid = tag("Site").rsplit("/", 1)[-1]
            if not gid or gid in seen or tag("GameType") != "20" or tag("Result") not in ("2-0", "0-2", "1-0", "0-1") \
                    or tag("Termination") != "Normal":
                continue
            seen.add(gid)
            with tempfile.TemporaryDirectory() as tmp:
                src, dst = Path(tmp) / "g.pdn", Path(tmp) / "g.json"
                src.write_text(g, encoding="utf-8")
                try:
                    with contextlib.redirect_stdout(io.StringIO()):
                        pdn2json.main(str(src), str(dst))
                except (SystemExit, Exception) as exc:  # noqa: BLE001
                    print(f"  {gid}: skipped ({exc})", file=sys.stderr)
                    continue
                game = json.loads(dst.read_text(encoding="utf-8"))
            speed = fit(lambda s: seconds(game, s), a.min, a.max)
            if speed and (a.users or mine < 3):
                save("draughts", gid, game, speed, seconds(game, speed))
                found += 1
                mine += 1
        print(f"{u}: read, {found} found so far", file=sys.stderr)
        if found >= a.want:
            break
        time.sleep(3)


if __name__ == "__main__":
    main()
