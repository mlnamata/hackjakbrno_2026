import React from 'react';
import { Composition, Still } from 'remotion';
import { Main } from './Main';
import { Thumbnail } from './Thumbnail';
import { DeckIntro, INTRO_FRAMES } from './Intro';
import { FPS, TOTAL } from './timeline';


export const Root: React.FC = () => (
  <>
    <Composition id="Cinematic" component={Main} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080}
      defaultProps={{ bgm: true, captions: true }} />
    <Composition id="DeckIntro" component={DeckIntro} durationInFrames={INTRO_FRAMES} fps={FPS} width={1920} height={1080} />
    <Still id="Thumbnail" component={Thumbnail} width={1280} height={720} />
  </>
);
