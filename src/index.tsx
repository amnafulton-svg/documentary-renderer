import React from 'react';
import {Composition, registerRoot, staticFile} from 'remotion';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/800.css';
import '@fontsource/noto-sans-symbols-2/400.css';
import {ChessGame, chessFrames} from './Chess';
import {DraughtsGame, gameFrames} from './Draughts';

type Props = {file: string; theme: string};
const load = (props: Props) => fetch(staticFile(props.file)).then((r) => r.json());
const shared = {fps: 30, width: 1920, height: 1080, durationInFrames: 300, defaultProps: {file: 'games/none.json', theme: 'wood'}};

registerRoot(() => <>
  <Composition id="chess" component={ChessGame} {...shared} calculateMetadata={async ({props}) => ({durationInFrames: chessFrames(await load(props))})} />
  <Composition id="draughts" component={DraughtsGame} {...shared} calculateMetadata={async ({props}) => ({durationInFrames: gameFrames(await load(props))})} />
</>);
