"""What both pickers share: the player lists, the download, the fit into 3:00-3:30, the games already used."""
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAMES = ROOT / "public" / "games"
USED = ROOT / "used.txt"
MIN_SPEED, MAX_SPEED = 0.6, 1.3  # < 1 is faster, > 1 slower; beyond this a game is hard to follow or drags


def get(url, accept=None):
    head = {"User-Agent": "board-videos/1.0"}
    if accept:
        head["Accept"] = accept
    for wait in (65, 65, 0):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=head), timeout=120).read().decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            if exc.code != 429 or not wait:
                raise
            print("the site asks us to slow down: waiting a minute", file=sys.stderr)
            time.sleep(wait)


def used():
    return set(USED.read_text().split()) if USED.is_file() else set()


def fit(seconds, lo, hi):
    """The speed closest to normal (1.0) that puts the video in range; None if none does."""
    speeds = [k / 100 for k in range(int(MIN_SPEED * 100), int(MAX_SPEED * 100) + 1)]
    ok = [s for s in speeds if lo <= seconds(s) <= hi]
    return min(ok, key=lambda s: abs(s - 1)) if ok else None


def save(kind, gid, game, speed, secs):
    GAMES.mkdir(parents=True, exist_ok=True)
    game["speed"] = speed
    (GAMES / f"{gid}.json").write_text(json.dumps(game, ensure_ascii=False), encoding="utf-8")
    extra = game.get("opening") or ""
    if kind == "draughts":
        extra = f"biggest capture {max((len(p['cap']) for p in game['plies']), default=0)}, {sum(p['promote'] for p in game['plies'])} kings made"
    print(f"{gid}\t{int(secs // 60)}:{int(secs % 60):02d}\tspeed {speed}\t{len(game['plies'])} plies\t{game['white']} ({game['whiteElo']}) vs "
          f"{game['black']} ({game['blackElo']})\t{game['result']}\t{game.get('ending') or game['termination']}\t{extra}\tlast move {game['plies'][-1]['san']}", flush=True)
