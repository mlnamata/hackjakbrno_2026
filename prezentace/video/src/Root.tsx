import React from 'react';
import { Composition, Still } from 'remotion';
import { Main } from './Main';
import { Thumbnail } from './Thumbnail';
import { FPS, TOTAL } from './timeline';


export const Root: React.FC = () => (
  <>
    <Composition id="Cinematic" component={Main} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080}
      defaultProps={{ bgm: true, captions: true }} />
    <Still id="Thumbnail" component={Thumbnail} width={1280} height={720} />
  </>
);
