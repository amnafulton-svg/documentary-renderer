// A Lichess game replayed as a 16:9 video: the same layout as the draughts video (board left; players, clocks,
// captured pieces and moves right). Game files come from tools/pick_chess.py.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, staticFile, useCurrentFrame, continueRender, delayRender} from 'remotion';
import {THEMES} from './Draughts';

export type CPly = {c: 'w' | 'b'; from: number; to: number; san: string; cap?: number; rook?: [number, number]; promo?: string; clock?: number};
export type CGame = {white: string; black: string; whiteElo?: string; blackElo?: string; whiteTitle?: string; blackTitle?: string;
  result?: string; event?: string; date?: string; timeControl?: string; base?: number | null; termination?: string; opening?: string;
  ending?: string | null; speed?: number; plies: CPly[]};

// the first move starts in the first frames; "speed" (in the game's json) fits a game into 3:00-3:30.
// Rounded the same way in tools/pick_chess.py and tools/sfx.py: floor(x * speed + 0.5).
export const C_INTRO = 2, C_OUTRO = 150;
export const chessPace = (g: CGame) => {
  const r = (x: number) => Math.max(2, Math.floor(x * (g.speed || 1) + 0.5));
  return {PLY: r(45), SLIDE: r(14)};
};
export const chessFrames = (g: CGame) => C_INTRO + chessPace(g).PLY * g.plies.length + C_OUTRO;

const BOARD = 960, X0 = 90, Y0 = 60, CELL = BOARD / 8;
let C = {...THEMES.wood, line: 'rgba(255,255,255,.08)', text: '#f3ece0', dim: 'rgba(243,236,224,.55)', check: 'rgba(220,40,30,.85)'};
const FONT = "'Poppins', sans-serif";
const VALUE: Record<string, number> = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0};
// the filled glyphs for both sides (coloured below); U+FE0E keeps the pawn from turning into an emoji
const GLYPH: Record<string, string> = {k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎'};

type P = {color: 'w' | 'b'; type: string};
const xy = (s: number) => ({x: (s % 8) * CELL + CELL / 2, y: (7 - Math.floor(s / 8)) * CELL + CELL / 2});
const clock = (s: number | null | undefined) => (s == null ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);

const start = () => {
  const b = new Map<number, P>();
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  back.forEach((t, f) => { b.set(f, {color: 'w', type: t}); b.set(56 + f, {color: 'b', type: t}); });
  for (let f = 0; f < 8; f++) { b.set(8 + f, {color: 'w', type: 'p'}); b.set(48 + f, {color: 'b', type: 'p'}); }
  return b;
};
const apply = (b: Map<number, P>, p: CPly, taken: P[]) => {
  const piece = b.get(p.from)!;
  if (p.cap != null && b.get(p.cap)) { taken.push(b.get(p.cap)!); b.delete(p.cap); }
  b.delete(p.from);
  b.set(p.to, p.promo ? {color: piece.color, type: p.promo} : piece);
  if (p.rook) { const r = b.get(p.rook[0])!; b.delete(p.rook[0]); b.set(p.rook[1], r); }
};

const Piece: React.FC<{p: P; x: number; y: number; size?: number; opacity?: number; lift?: number; onDark?: boolean}> = ({p, x, y, size = CELL, opacity = 1, lift = 0, onDark = false}) => {
  const w = p.color === 'w';
  return <div style={{position: 'absolute', left: x - size / 2, top: y - size / 2 - lift, width: size, height: size, display: 'flex', alignItems: 'center',
    justifyContent: 'center', opacity, fontFamily: "'Apple Symbols', 'Segoe UI Symbol', 'Noto Sans Symbols 2', 'DejaVu Sans', serif", fontSize: size * 0.82, lineHeight: 1,
    color: w ? '#fbf6ea' : '#1d1a17', WebkitTextStroke: `${size * (onDark && !w ? 0.04 : 0.018)}px ${w ? '#3b3127' : onDark ? '#b9ab95' : '#000'}`,
    filter: `drop-shadow(0 ${3 + lift / 4}px ${3 + lift / 3}px rgba(0,0,0,${w ? 0.45 : 0.35}))`}}>
    <span style={{transform: `translateY(${size * 0.02}px)`}}>{GLYPH[p.type]}</span>
  </div>;
};

export const ChessGame: React.FC<{file: string; theme?: string}> = ({file, theme = 'wood'}) => {
  C = {...C, ...(THEMES[theme] || THEMES.wood)};
  const [g, setG] = React.useState<CGame | null>(null);
  const [h] = React.useState(() => delayRender('game'));
  React.useEffect(() => {
    fetch(staticFile(file)).then((r) => r.json()).then((x) => { setG(x); continueRender(h); });
  }, [file, h]);
  const f = useCurrentFrame();
  if (!g) return null;

  const {PLY: C_PLY, SLIDE} = chessPace(g);
  const n = g.plies.length, end = C_INTRO + C_PLY * n;
  const ended = f >= end;
  const i = f < C_INTRO ? -1 : Math.min(n - 1, Math.floor((f - C_INTRO) / C_PLY));
  const local = f - C_INTRO - i * C_PLY;
  const board = start(), taken: P[] = [];
  for (let k = 0; k < i; k++) apply(board, g.plies[k], taken);
  const cur = i >= 0 && !ended ? g.plies[i] : null;
  if (ended) apply(board, g.plies[n - 1], taken);
  const arrived = !cur || local >= SLIDE;
  if (cur && arrived) apply(board, cur, taken);
  const shown = ended ? n : i + (cur && arrived ? 1 : 0);
  const last = shown > 0 ? g.plies[shown - 1] : null;

  // the piece in flight (and the castling rook beside it); the captured piece fades as it is reached
  const e = Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, local / SLIDE)));
  const flying: {p: P; x: number; y: number; lift: number}[] = [];
  let fadeSq: number | null = null, fade = 1;
  if (cur && !arrived) {
    const go = (a: number, b: number, lift: number) => {
      const p = board.get(a)!, A = xy(a), B = xy(b);
      board.delete(a);
      flying.push({p, x: A.x + (B.x - A.x) * e, y: A.y + (B.y - A.y) * e, lift: Math.sin(Math.PI * e) * lift});
    };
    go(cur.from, cur.to, 16);
    if (cur.rook) go(cur.rook[0], cur.rook[1], 8);
    if (cur.cap != null) { fadeSq = cur.cap; fade = interpolate(e, [0.55, 1], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}); }
  }
  // a king in check glows red
  let checked: number | null = null;
  if (last && /[+#]$/.test(last.san)) {
    for (const [s, p] of board) if (p.type === 'k' && p.color !== last.c) checked = s;
  }

  const clk = (side: 'w' | 'b') => {
    let v: number | null = g.base ?? null;
    for (let k = 0; k < shown; k++) if (g.plies[k].c === side && g.plies[k].clock != null) v = g.plies[k].clock!;
    if (cur && !arrived && cur.c === side && cur.clock != null && v != null) v = v + (cur.clock - v) * (local / SLIDE);
    return v;
  };
  const toMove: 'w' | 'b' | null = ended ? null : !last ? 'w' : last.c === 'w' ? 'b' : 'w';
  const material = (side: 'w' | 'b') => taken.filter((p) => p.color !== side).reduce((a, p) => a + VALUE[p.type], 0);

  const endIn = interpolate(f, [end + 10, end + 28], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
  const winner = g.result === '1-0' ? g.white : g.result === '0-1' ? g.black : null;
  const how = g.ending === 'checkmate' ? 'Checkmate' : g.termination === 'Time forfeit' ? 'On time' : g.result === '1/2-1/2' ? 'Draw' : 'Resignation';

  const rows: {n: number; w?: string; b?: string; wi: number; bi: number}[] = [];
  g.plies.forEach((p, k) => {
    if (p.c === 'w' || !rows.length) rows.push({n: rows.length + 1, wi: -1, bi: -1});
    const row = rows[rows.length - 1];
    if (p.c === 'w') { row.w = p.san; row.wi = k; } else { row.b = p.san; row.bi = k; }
  });
  const VIS = 9;
  const curRow = shown <= 0 ? 0 : Math.max(0, rows.findIndex((r) => r.wi === shown - 1 || r.bi === shown - 1));
  const first = Math.max(0, Math.min(rows.length - VIS, curRow - VIS + 2));

  const Player: React.FC<{side: 'w' | 'b'}> = ({side}) => {
    const name = side === 'w' ? g.white : g.black, elo = side === 'w' ? g.whiteElo : g.blackElo;
    const title = side === 'w' ? g.whiteTitle : g.blackTitle;
    const on = toMove === side, won = ended && winner === name;
    const mine = taken.filter((p) => p.color !== side).sort((a, b) => VALUE[b.type] - VALUE[a.type]);
    const lead = material(side) - material(side === 'w' ? 'b' : 'w');
    return <div style={{padding: '18px 26px', background: C.panel, borderRadius: 14, border: `1px solid ${on ? C.accent : C.line}`}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 18}}>
        <div style={{flex: 1, minWidth: 0}}>
          <div style={{fontSize: 36, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
            {title ? <span style={{color: C.accent, marginRight: 12}}>{title}</span> : null}{name}{won ? <span style={{color: C.accent}}>  ✓</span> : null}</div>
          <div style={{fontSize: 21, color: C.dim}}>{elo}</div>
        </div>
        <div style={{fontSize: 46, fontWeight: 600, fontVariantNumeric: 'tabular-nums', padding: '6px 18px', borderRadius: 10,
          background: on ? C.text : 'rgba(255,255,255,.06)', color: on ? C.bg : C.dim}}>{clock(clk(side))}</div>
      </div>
      <div style={{position: 'relative', height: 40, marginTop: 6, display: 'flex', alignItems: 'center'}}>
        {mine.map((p, k) => <div key={k} style={{position: 'relative', width: 22, height: 40}}><Piece p={p} x={16} y={20} size={40} onDark /></div>)}
        {lead > 0 ? <div style={{marginLeft: 26, fontSize: 22, fontWeight: 600, color: C.dim}}>+{lead}</div> : null}
      </div>
    </div>;
  };

  const tc = g.timeControl && /^\d+\+\d+$/.test(g.timeControl) ? `${Number(g.timeControl.split('+')[0]) / 60}+${g.timeControl.split('+')[1]}` : '';
  return <AbsoluteFill style={{background: `radial-gradient(circle at 30% 40%, ${C.glow} 0%, ${C.bg} 70%)`, fontFamily: FONT, color: C.text}}>
    <div style={{position: 'absolute', left: X0 - 16, top: Y0 - 16, width: BOARD + 32, height: BOARD + 32, borderRadius: 10, background: C.frame,
      boxShadow: '0 30px 60px rgba(0,0,0,.55)'}}>
      <div style={{position: 'absolute', left: 16, top: 16, width: BOARD, height: BOARD}}>
        {Array.from({length: 64}, (_, k) => {
          const r = Math.floor(k / 8), c = k % 8, s = (7 - r) * 8 + c, dark = (r + c) % 2 === 1;
          const lit = last && (s === last.from || s === last.to);
          return <div key={k} style={{position: 'absolute', left: c * CELL, top: r * CELL, width: CELL, height: CELL, background: dark ? C.dark : C.light}}>
            {lit ? <div style={{position: 'absolute', inset: 0, background: C.last}} /> : null}
            {s === checked ? <div style={{position: 'absolute', inset: 0, background: `radial-gradient(circle, ${C.check} 0%, rgba(220,40,30,0) 70%)`}} /> : null}
            {c === 0 ? <div style={{position: 'absolute', left: 6, top: 4, fontSize: 18, fontWeight: 600, color: dark ? C.light : C.dark}}>{8 - r}</div> : null}
            {r === 7 ? <div style={{position: 'absolute', right: 7, bottom: 2, fontSize: 18, fontWeight: 600, color: dark ? C.light : C.dark}}>{'abcdefgh'[c]}</div> : null}
          </div>;
        })}
        {[...board.entries()].map(([s, p]) => <Piece key={s} p={p} {...xy(s)} opacity={s === fadeSq ? fade : 1} />)}
        {flying.map((m, k) => <Piece key={`m${k}`} p={m.p} x={m.x} y={m.y} lift={m.lift} />)}
        {ended ? <AbsoluteFill style={{background: `rgba(10,9,7,${0.72 * endIn})`, alignItems: 'center', justifyContent: 'center'}}>
          <div style={{opacity: endIn, transform: `translateY(${(1 - endIn) * 20}px)`, textAlign: 'center'}}>
            <div style={{fontSize: 34, color: C.accent, fontWeight: 600, letterSpacing: 6, textTransform: 'uppercase'}}>{how}</div>
            <div style={{fontSize: 84, fontWeight: 800, letterSpacing: -1}}>{winner ? `${winner} wins` : 'Draw'}</div>
            <div style={{fontSize: 34, color: C.dim, fontWeight: 600, marginTop: 4}}>{g.result?.replace('1/2', '½').replace('1/2', '½')}</div>
          </div>
        </AbsoluteFill> : null}
      </div>
    </div>
    <div style={{position: 'absolute', left: 1140, top: Y0 - 16, width: 690, height: BOARD + 32, display: 'flex', flexDirection: 'column', gap: 16}}>
      <div>
        <div style={{fontSize: 20, letterSpacing: 4, color: C.dim, fontWeight: 500, textTransform: 'uppercase'}}>
          {(g.event || 'Game').replace(/ game$/i, '').replace(/ https?:\S+/, '')}{tc ? ` · ${tc}` : ''}{g.date ? ` · ${g.date.replace(/\./g, '-')}` : ''}</div>
        {g.opening ? <div style={{fontSize: 24, color: C.text, fontWeight: 500, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{g.opening}</div> : null}
      </div>
      <Player side="b" />
      <div style={{flex: 1, background: C.panel, borderRadius: 14, border: `1px solid ${C.line}`, padding: '12px 0', overflow: 'hidden'}}>
        {rows.slice(first, first + VIS).map((r) => {
          const cell = (san: string | undefined, k: number) => {
            const now = k === shown - 1, done = k >= 0 && k < shown;
            return <div style={{flex: 1, fontSize: 30, fontWeight: now ? 600 : 500, padding: '4px 14px', borderRadius: 8,
              background: now ? `${C.accent}2e` : 'transparent', color: now ? C.accent : C.text}}>{done ? san || '' : ''}</div>;
          };
          return <div key={r.n} style={{display: 'flex', alignItems: 'center', padding: '0 22px', height: 56}}>
            <div style={{width: 70, fontSize: 24, color: C.dim, fontVariantNumeric: 'tabular-nums'}}>{r.n}.</div>
            {cell(r.w, r.wi)}{cell(r.b, r.bi)}
          </div>;
        })}
      </div>
      <Player side="w" />
    </div>
  </AbsoluteFill>;
};
