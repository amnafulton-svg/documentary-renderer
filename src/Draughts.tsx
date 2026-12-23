// A Lidraughts game replayed as a 16:9 video: the board on the left, the players, clocks and moves on the right.
// Game files come from tools/pick_draughts.py.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, staticFile, useCurrentFrame, continueRender, delayRender} from 'remotion';

export type Ply = {c: 'w' | 'b'; path: number[]; cap: number[]; promote: boolean; san: string; clockw: number | null; clockb: number | null};
export type Game = {white: string; black: string; whiteElo?: string; blackElo?: string; result?: string; event?: string; date?: string;
  timeControl?: string; base?: number | null; termination?: string; plies: Ply[]; speed?: number};

const FPS = 30;
// INTRO 2: the first move starts in the first frames, the board is there from frame 0
export const INTRO = 2, OUTRO = 150;
// pace in frames at speed 1; a game's "speed" (in its json, < 1 = faster) fits a long game into 3:00-3:30
//. Rounded the same way in tools/pick.py and tools/sfx.py: floor(x * speed + 0.5).
const BASE = {MOVE: 12, HOP: 11, HOLD: 14, REMOVE: 8};
export const paceOf = (g: Game) => {
  const s = g.speed || 1, r = (x: number) => Math.max(2, Math.floor(x * s + 0.5));
  return {MOVE: r(BASE.MOVE), HOP: r(BASE.HOP), HOLD: r(BASE.HOLD), REMOVE: r(BASE.REMOVE)};
};
export const plyLen = (p: Ply, P = BASE) => (p.cap.length ? (p.path.length - 1) * P.HOP + P.REMOVE + P.HOLD : P.MOVE + P.HOLD);
export const gameFrames = (g: Game) => { const P = paceOf(g); return INTRO + g.plies.reduce((a, p) => a + plyLen(p, P), 0) + OUTRO; };

const BOARD = 960, X0 = 90, Y0 = 60, CELL = BOARD / 10;
// colour themes, one per video (blue, red, green... not always the dark one)
type Theme = {bg: string; glow: string; panel: string; frame: string; light: string; dark: string; accent: string; last: string};
export const THEMES: Record<string, Theme> = {
  wood:   {bg: '#16140f', glow: '#262219', panel: '#201d17', frame: '#3a2a1a', light: '#ecd3a8', dark: '#a8703f', accent: '#e6b54a', last: 'rgba(196,206,60,.55)'},
  blue:   {bg: '#0b1a33', glow: '#17325e', panel: '#12264a', frame: '#0a1730', light: '#dbe6f2', dark: '#4f79a8', accent: '#5cc8ff', last: 'rgba(92,200,255,.45)'},
  red:    {bg: '#2a0b0e', glow: '#511419', panel: '#3a1216', frame: '#22080b', light: '#f2ddd6', dark: '#a8463f', accent: '#ff7a59', last: 'rgba(255,190,80,.5)'},
  green:  {bg: '#0b2416', glow: '#16432a', panel: '#12331f', frame: '#081a10', light: '#e6eed6', dark: '#5f8f4e', accent: '#b8e35a', last: 'rgba(240,220,80,.5)'},
  purple: {bg: '#1c1033', glow: '#35205e', panel: '#28184a', frame: '#140b26', light: '#e9e0f4', dark: '#7a5aa8', accent: '#c79bff', last: 'rgba(255,210,90,.5)'},
  teal:   {bg: '#062628', glow: '#0e4a4c', panel: '#0c3537', frame: '#041a1b', light: '#dff0ec', dark: '#3f8f88', accent: '#4fe0c8', last: 'rgba(255,210,90,.5)'},
};
let C = {...THEMES.wood, line: 'rgba(255,255,255,.08)', text: '#f3ece0', dim: 'rgba(243,236,224,.55)'};
const FONT = "'Poppins', sans-serif";

const rc = (n: number) => {
  const r = Math.floor((n - 1) / 5), p = (n - 1) % 5;
  return {r, c: r % 2 === 0 ? 2 * p + 1 : 2 * p};
};
const xy = (n: number) => {
  const {r, c} = rc(n);
  return {x: c * CELL + CELL / 2, y: r * CELL + CELL / 2};
};
const clock = (s: number | null | undefined) => (s == null ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
const outcome = (g: Game) => {
  const r = g.result || '';
  if (/^(2-0|1-0)$/.test(r)) return {text: `${g.white} wins`, score: '2 – 0'};
  if (/^(0-2|0-1)$/.test(r)) return {text: `${g.black} wins`, score: '0 – 2'};
  if (/^(1-1|1\/2-1\/2)$/.test(r)) return {text: 'Draw', score: '1 – 1'};
  return {text: 'Game unfinished', score: ''};
};

type Piece = {color: 'w' | 'b'; king: boolean};
const startBoard = () => {
  const b = new Map<number, Piece>();
  for (let n = 1; n <= 20; n++) b.set(n, {color: 'b', king: false});
  for (let n = 31; n <= 50; n++) b.set(n, {color: 'w', king: false});
  return b;
};
const apply = (b: Map<number, Piece>, p: Ply) => {
  const piece = b.get(p.path[0])!;
  b.delete(p.path[0]);
  p.cap.forEach((s) => b.delete(s));
  b.set(p.path[p.path.length - 1], {color: piece.color, king: piece.king || p.promote});
};

const Disc: React.FC<{piece: Piece; x: number; y: number; opacity?: number; scale?: number; lift?: number}> = ({piece, x, y, opacity = 1, scale = 1, lift = 0}) => {
  const w = piece.color === 'w';
  const d = CELL * 0.8 * scale;
  const face = w ? 'radial-gradient(circle at 38% 32%, #fffdf6 0%, #f1e8d6 55%, #d9ccb2 100%)' : 'radial-gradient(circle at 38% 32%, #5a5550 0%, #26231f 55%, #121110 100%)';
  const rim = w ? '#bdae90' : '#050505';
  const disc = (dy: number, key: string) => <div key={key} style={{position: 'absolute', left: -d / 2, top: -d / 2 + dy, width: d, height: d, borderRadius: '50%', background: face,
    boxShadow: `0 ${4 * scale}px 0 ${rim}, inset 0 0 0 ${3 * scale}px ${w ? 'rgba(160,140,110,.35)' : 'rgba(255,255,255,.07)'}`}} />;
  return <div style={{position: 'absolute', left: x, top: y - lift, opacity}}>
    <div style={{position: 'absolute', left: -d / 2, top: -d / 2 + 6 + lift * 0.6, width: d, height: d, borderRadius: '50%', background: 'rgba(0,0,0,.35)', filter: `blur(${4 + lift / 3}px)`}} />
    {piece.king ? [disc(0, 'a'), disc(-9 * scale, 'b')] : disc(0, 'a')}
    {piece.king ? <div style={{position: 'absolute', left: -d / 2, top: -d / 2 - 9 * scale, width: d, height: d, display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: d * 0.42, color: w ? '#b08a2e' : C.accent}}>♛</div> : null}
  </div>;
};

export const DraughtsGame: React.FC<{file: string; theme?: string}> = ({file, theme = 'wood'}) => {
  C = {...C, ...(THEMES[theme] || THEMES.wood)};
  const [g, setG] = React.useState<Game | null>(null);
  const [h] = React.useState(() => delayRender('game'));
  React.useEffect(() => {
    fetch(staticFile(file)).then((r) => r.json()).then((x) => { setG(x); continueRender(h); });
  }, [file, h]);
  const f = useCurrentFrame();
  if (!g) return null;

  // where we are: the ply playing now and how far into it
  let t = INTRO, i = -1, local = 0;
  const starts: number[] = [];
  const P = paceOf(g);
  const {MOVE, HOP, REMOVE} = P;
  g.plies.forEach((p) => { starts.push(t); t += plyLen(p, P); });
  for (let k = 0; k < g.plies.length; k++) if (f >= starts[k]) { i = k; local = f - starts[k]; }
  const ended = f >= t;
  const board = startBoard();
  for (let k = 0; k < i; k++) apply(board, g.plies[k]);
  const cur = i >= 0 && !ended ? g.plies[i] : null;
  if (ended && i >= 0) apply(board, g.plies[i]);

  // the moving piece: along its path, hop by hop
  let moving: {piece: Piece; x: number; y: number; lift: number} | null = null;
  let fading: number[] = [], fade = 1, arrived = false;
  if (cur) {
    const piece = board.get(cur.path[0])!;
    board.delete(cur.path[0]);
    const hops = cur.path.length - 1;
    const per = cur.cap.length ? HOP : MOVE;
    const k = Math.min(hops - 1, Math.floor(local / per));
    const p = Math.min(1, (local - k * per) / per);
    const e = Easing.inOut(Easing.cubic)(local >= hops * per ? 1 : p);
    const a = xy(cur.path[local >= hops * per ? hops - 1 : k]), b = xy(cur.path[local >= hops * per ? hops : k + 1]);
    arrived = local >= hops * per;
    const lift = arrived ? 0 : Math.sin(Math.PI * e) * (cur.cap.length ? 26 : 10);
    moving = {piece: {...piece, king: piece.king || (cur.promote && arrived)}, x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, lift};
    fading = cur.cap;
    fade = cur.cap.length ? interpolate(local, [hops * per, hops * per + REMOVE], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}) : 1;
  }
  const shown = ended ? g.plies.length : Math.max(0, i + (cur && arrived ? 1 : 0));
  const last = ended ? g.plies[g.plies.length - 1] : cur && arrived ? cur : i > 0 ? g.plies[i - 1] : null;

  // clocks: the mover's clock runs down across its move
  const prev = (k: number, side: 'w' | 'b') => (k < 0 ? g.base ?? null : g.plies[k][side === 'w' ? 'clockw' : 'clockb']);
  const clk = (side: 'w' | 'b') => {
    if (ended || i < 0) return prev(ended ? g.plies.length - 1 : -1, side);
    if (cur && cur.c === side) {
      const a = prev(i - 1, side), b = prev(i, side);
      if (a == null || b == null) return b ?? a;
      return a + (b - a) * Math.min(1, local / plyLen(cur, P));
    }
    return prev(i - 1, side);
  };
  const toMove: 'w' | 'b' | null = ended ? null : cur ? cur.c : 'w';
  const count = (col: 'w' | 'b') => [...board.values()].filter((p) => p.color === col).length + (moving && moving.piece.color === col ? 1 : 0)
    - (fade < 0.5 ? fading.filter(() => col !== cur?.c).length : 0);

  const intro = 1;  // no fade-in: the game is moving from the first frames
  const out = outcome(g);
  const endIn = interpolate(f, [t, t + 18], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});

  // the move list: rows of "n. white black", the current one lit, the last rows in view
  const rows: {n: number; w?: string; b?: string; wi: number; bi: number}[] = [];
  g.plies.forEach((p, k) => {
    if (p.c === 'w' || !rows.length) rows.push({n: rows.length + 1, wi: -1, bi: -1});
    const row = rows[rows.length - 1];
    if (p.c === 'w') { row.w = p.san; row.wi = k; } else { row.b = p.san; row.bi = k; }
  });
  const VIS = 10;
  const curRow = shown <= 0 ? 0 : Math.max(0, rows.findIndex((r) => r.wi === shown - 1 || r.bi === shown - 1));
  const first = Math.max(0, Math.min(rows.length - VIS, curRow - VIS + 2));

  const Player: React.FC<{side: 'w' | 'b'}> = ({side}) => {
    const name = side === 'w' ? g.white : g.black, elo = side === 'w' ? g.whiteElo : g.blackElo;
    const on = toMove === side;
    const won = ended && ((side === 'w' && /^(2-0|1-0)$/.test(g.result || '')) || (side === 'b' && /^(0-2|0-1)$/.test(g.result || '')));
    return <div style={{display: 'flex', alignItems: 'center', gap: 22, padding: '22px 26px', background: C.panel, borderRadius: 14,
      border: `1px solid ${on ? C.accent : C.line}`}}>
      <div style={{position: 'relative', width: 54, height: 54}}><Disc piece={{color: side, king: false}} x={27} y={27} scale={0.62} /></div>
      <div style={{flex: 1, minWidth: 0}}>
        <div style={{fontSize: 38, fontWeight: 600, color: C.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{name}{won ? <span style={{color: C.accent}}>  ✓</span> : null}</div>
        <div style={{fontSize: 22, color: C.dim, marginTop: 2}}>{elo ? `${elo} · ` : ''}{count(side)} pieces</div>
      </div>
      <div style={{fontSize: 46, fontWeight: 600, fontVariantNumeric: 'tabular-nums', padding: '6px 18px', borderRadius: 10,
        background: on ? C.text : 'rgba(255,255,255,.06)', color: on ? C.bg : C.dim}}>{clock(clk(side))}</div>
    </div>;
  };

  const tc = g.timeControl && /^\d+\+\d+$/.test(g.timeControl) ? `${Number(g.timeControl.split('+')[0]) / 60}+${g.timeControl.split('+')[1]}` : '';
  return <AbsoluteFill style={{background: `radial-gradient(circle at 30% 40%, ${C.glow} 0%, ${C.bg} 70%)`, fontFamily: FONT, color: C.text}}>
    {/* board */}
    <div style={{position: 'absolute', left: X0 - 16, top: Y0 - 16, width: BOARD + 32, height: BOARD + 32, borderRadius: 10, background: C.frame,
      boxShadow: '0 30px 60px rgba(0,0,0,.55)', opacity: intro, transform: `scale(${0.96 + 0.04 * intro})`}}>
      <div style={{position: 'absolute', left: 16, top: 16, width: BOARD, height: BOARD}}>
        {Array.from({length: 100}, (_, k) => {
          const r = Math.floor(k / 10), c = k % 10, dark = (r + c) % 2 === 1;
          const n = dark ? r * 5 + Math.floor(c / 2) + 1 : 0;
          const lit = last && (n === last.path[0] || n === last.path[last.path.length - 1]);
          return <div key={k} style={{position: 'absolute', left: c * CELL, top: r * CELL, width: CELL, height: CELL, background: dark ? C.dark : C.light}}>
            {lit ? <div style={{position: 'absolute', inset: 0, background: C.last}} /> : null}
            {dark ? <div style={{position: 'absolute', left: 6, top: 3, fontSize: 15, fontWeight: 500, color: 'rgba(255,240,220,.45)'}}>{n}</div> : null}
          </div>;
        })}
        {[...board.entries()].map(([n, p]) => {
          const {x, y} = xy(n);
          const gone = fading.includes(n);
          return <Disc key={n} piece={p} x={x} y={y} opacity={gone ? fade : 1} scale={gone ? 0.85 + 0.15 * fade : 1} />;
        })}
        {moving ? <Disc piece={moving.piece} x={moving.x} y={moving.y} lift={moving.lift} /> : null}
        {ended ? <AbsoluteFill style={{background: `rgba(10,9,7,${0.55 * endIn})`, alignItems: 'center', justifyContent: 'center'}}>
          <div style={{opacity: endIn, transform: `translateY(${(1 - endIn) * 20}px)`, textAlign: 'center'}}>
            <div style={{fontSize: 84, fontWeight: 800, letterSpacing: -1}}>{out.text}</div>
            <div style={{fontSize: 34, color: C.accent, fontWeight: 600, marginTop: 6}}>{out.score}{g.termination && g.termination !== 'Normal' ? ` · ${g.termination.toLowerCase()}` : ''}</div>
          </div>
        </AbsoluteFill> : null}
      </div>
    </div>
    {/* right panel */}
    <div style={{position: 'absolute', left: 1140, top: Y0 - 16, width: 690, height: BOARD + 32, display: 'flex', flexDirection: 'column', gap: 18,
      opacity: intro, transform: `translateX(${(1 - intro) * 30}px)`}}>
      <div style={{fontSize: 20, letterSpacing: 4, color: C.dim, fontWeight: 500, textTransform: 'uppercase'}}>
        {(g.event || 'Game').replace(/ game$/i, '')}{tc ? ` · ${tc}` : ''}{g.date ? ` · ${g.date.replace(/\./g, '-')}` : ''}
      </div>
      <Player side="b" />
      <div style={{flex: 1, background: C.panel, borderRadius: 14, border: `1px solid ${C.line}`, padding: '14px 0', overflow: 'hidden'}}>
        {rows.slice(first, first + VIS).map((r) => {
          const cell = (san: string | undefined, k: number) => {
            const now = k === shown - 1, done = k >= 0 && k < shown;
            return <div style={{flex: 1, fontSize: 30, fontWeight: now ? 600 : 500, fontVariantNumeric: 'tabular-nums', padding: '4px 14px', borderRadius: 8,
              background: now ? `${C.accent}2e` : 'transparent', color: now ? C.accent : C.text}}>{done ? san || '' : ''}</div>;
          };
          return <div key={r.n} style={{display: 'flex', alignItems: 'center', padding: '0 22px', height: 60}}>
            <div style={{width: 70, fontSize: 24, color: C.dim, fontVariantNumeric: 'tabular-nums'}}>{r.n}.</div>
            {cell(r.w, r.wi)}{cell(r.b, r.bi)}
          </div>;
        })}
      </div>
      <Player side="w" />
    </div>
  </AbsoluteFill>;
};
