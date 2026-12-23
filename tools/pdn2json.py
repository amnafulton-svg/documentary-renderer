"""Lidraughts PDN (international 10x10, with %clock) -> the video's game file.
    python pdn2json.py game.pdn out.json
Each ply: who moved, the full path of squares (multi-captures rebuilt by searching the legal capture), the captured
squares, a promotion flag, the notation and both clocks after the move."""
import json, re, sys


def rc(n):
    r = (n - 1) // 5
    p = (n - 1) % 5
    return r, (2 * p + 1 if r % 2 == 0 else 2 * p)


def sq(r, c):
    if not (0 <= r < 10 and 0 <= c < 10) or (r + c) % 2 == 0:
        return None
    return r * 5 + c // 2 + 1


DIRS = [(-1, -1), (-1, 1), (1, -1), (1, 1)]


def captures(board, start, color, king):
    """All capture sequences from start: list of (path, captured)."""
    out = []

    def go(cur, path, taken):
        r, c = rc(cur)
        found = False
        for dr, dc in DIRS:
            rr, cc = r + dr, c + dc
            # walk to the first piece on this diagonal (a man: only the adjacent square)
            while king and sq(rr, cc) and board.get(sq(rr, cc)) is None:
                rr, cc = rr + dr, cc + dc
            s = sq(rr, cc)
            if not s or s in taken or board.get(s) is None or board[s][0] == color:
                continue
            lr, lc = rr + dr, cc + dc
            while sq(lr, lc) and (board.get(sq(lr, lc)) is None or sq(lr, lc) == start):
                found = True
                go(sq(lr, lc), path + [sq(lr, lc)], taken + [s])
                if not king:
                    break
                lr, lc = lr + dr, lc + dc
        if not found and taken:
            out.append((path, taken))

    go(start, [start], [])
    return out


def main(src, dst):
    text = open(src, encoding="utf-8").read()
    tags = dict(re.findall(r'\[(\w+) "([^"]*)"\]', text))
    body = re.sub(r'^\[\w+ "[^"]*"\]\s*$', "", text, flags=re.M)  # the tag lines only: [%clock] lives in comments
    body = body[body.find("1."):] if "1." in body else body
    toks = re.findall(r"\{[^}]*\}|\d+\.(?:\.\.)?|[0-9]+(?:[-x][0-9]+)+|1-0|0-1|1/2-1/2|2-0|0-2|1-1|\*", body)
    board = {}
    for n in range(1, 21):
        board[n] = ("b", False)
    for n in range(31, 51):
        board[n] = ("w", False)
    plies, color = [], "w"
    for t in toks:
        if t.startswith("{"):
            m = re.findall(r"([wWbB])(\d+):(\d+):(\d+)", t)
            if m and plies:
                for side, h, mi, s in m:
                    plies[-1]["clock" + side.lower()] = int(h) * 3600 + int(mi) * 60 + int(s)
            continue
        if re.fullmatch(r"\d+\.(\.\.)?", t) or t in ("1-0", "0-1", "1/2-1/2", "2-0", "0-2", "1-1", "*"):
            continue
        squares = [int(x) for x in re.split(r"[-x]", t)]
        a, b = squares[0], squares[-1]
        piece = board.get(a)
        if piece is None or piece[0] != color:
            raise SystemExit(f"ply {len(plies) + 1}: no {color} piece on {a} ({t})")
        king = piece[1]
        if "x" in t:
            opts = [o for o in captures(board, a, color, king) if o[0][-1] == b]
            if len(squares) > 2:  # the notation lists the squares passed through
                opts = [o for o in opts if all(s in o[0] for s in squares[1:-1])] or opts
            if not opts:
                raise SystemExit(f"ply {len(plies) + 1}: no capture {t}")
            best = max(len(o[1]) for o in opts)
            path, taken = next(o for o in opts if len(o[1]) == best)
        else:
            path, taken = [a, b], []
        del board[a]
        for s in taken:
            del board[s]
        r, _ = rc(b)
        promote = not king and ((color == "w" and r == 0) or (color == "b" and r == 9))
        board[b] = (color, king or promote)
        plies.append({"c": color, "path": path, "cap": taken, "promote": promote, "san": t})
        color = "b" if color == "w" else "w"
    cw = cb = None
    for p in plies:  # carry the clocks forward
        cw = p.get("clockw", cw)
        cb = p.get("clockb", cb)
        p["clockw"], p["clockb"] = cw, cb
    tc = tags.get("TimeControl", "")
    base = int(tc.split("+")[0]) if tc.split("+")[0].isdigit() else None
    out = {"white": tags.get("White"), "black": tags.get("Black"), "whiteElo": tags.get("WhiteElo"),
           "blackElo": tags.get("BlackElo"), "result": tags.get("Result"), "event": tags.get("Event"),
           "date": tags.get("Date"), "site": tags.get("Site"), "timeControl": tc, "base": base,
           "termination": tags.get("Termination"), "plies": plies}
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"{out['white']} vs {out['black']}: {len(plies)} plies, result {out['result']}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
