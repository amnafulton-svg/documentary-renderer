"""Lichess games that make a good video: decisive, not lost on time, never used before, 3:00-3:30 long.
    python tools/pick_chess.py [--want 10] [--per 20] [player ...]      (no player: today's top blitz players)
Writes public/games/<id>.json and prints one line per game."""
import argparse
import io
import json
import re
import sys
import time

import chess
import chess.pgn
from common import fit, get, save, used

INTRO, OUTRO, PLY, FPS = 2, 150, 45, 30  # as in src/Chess.tsx


def convert(game):
    b = game.board()
    plies = []
    for node in game.mainline():
        m = node.move
        p = {"c": "w" if b.turn else "b", "from": m.from_square, "to": m.to_square, "san": b.san(m)}
        if b.is_en_passant(m):
            p["cap"] = m.to_square + (-8 if b.turn else 8)
        elif b.piece_at(m.to_square):
            p["cap"] = m.to_square
        if b.is_castling(m):
            rank = 0 if b.turn else 7
            kingside = chess.square_file(m.to_square) > 4
            p["rook"] = [chess.square(7 if kingside else 0, rank), chess.square(5 if kingside else 3, rank)]
        if m.promotion:
            p["promo"] = chess.piece_symbol(m.promotion)
        clk = node.clock()
        if clk is not None:
            p["clock"] = round(clk)
        b.push(m)
        plies.append(p)
    h = game.headers
    tc = h.get("TimeControl", "")
    return {"white": h.get("White"), "black": h.get("Black"), "whiteElo": h.get("WhiteElo"), "blackElo": h.get("BlackElo"),
            "whiteTitle": h.get("WhiteTitle"), "blackTitle": h.get("BlackTitle"), "result": h.get("Result"),
            "event": h.get("Event"), "date": h.get("UTCDate") or h.get("Date"), "site": h.get("Site"), "timeControl": tc,
            "base": int(tc.split("+")[0]) if tc.split("+")[0].isdigit() else None, "termination": h.get("Termination"),
            "opening": h.get("Opening"), "ending": "checkmate" if b.is_checkmate() else None, "plies": plies}



def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("users", nargs="*")
    ap.add_argument("--want", type=int, default=10)
    ap.add_argument("--per", type=int, default=20)
    ap.add_argument("--min", type=float, default=180)
    ap.add_argument("--max", type=float, default=209)
    a = ap.parse_args()
    users = a.users or [u["username"] for u in json.loads(get("https://lichess.org/api/player/top/50/blitz",
                                                                "application/vnd.lichess.v3+json"))["users"]]
    seen, found = used(), 0
    for u in users:
        mine = 0  # from the top list, at most 3 games of one player: a varied batch
        pgn = io.StringIO(get(f"https://lichess.org/api/games/user/{u}?max={a.per}&clocks=true&opening=true&perfType=blitz"))
        while (game := chess.pgn.read_game(pgn)) is not None:
            h = game.headers
            gid = h.get("Site", "").rsplit("/", 1)[-1]
            if gid in seen or h.get("Result") not in ("1-0", "0-1") or h.get("Variant", "Standard") != "Standard" \
                    or h.get("Termination") != "Normal":
                continue
            seen.add(gid)
            g = convert(game)
            secs = lambda s: (INTRO + OUTRO + max(2, int(PLY * s + 0.5)) * len(g["plies"])) / FPS
            speed = fit(secs, a.min, a.max)
            if speed and (a.users or mine < 3):
                save("chess", gid, g, speed, secs(speed))
                found += 1
                mine += 1
        print(f"{u}: read, {found} found so far", file=sys.stderr)
        if found >= a.want:
            break
        time.sleep(3)


if __name__ == "__main__":
    main()
