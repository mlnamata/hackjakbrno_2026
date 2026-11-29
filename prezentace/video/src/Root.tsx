import React from 'react';
import { Composition, Still } from 'remotion';
import { Main } from './Main';
import { Thumbnail } from './Thumbnail';
import { DeckIntro, DeckIntro2, INTRO2_FRAMES, INTRO_END } from './Intro';
import { CLIPS, CLIP_H, CLIP_W, DeckClip } from './DeckClips';
import { FPS, TOTAL } from './timeline';


export const Root: React.FC = () => (
  <>
    <Composition id="Cinematic" component={Main} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080}
      defaultProps={{ bgm: true, captions: true }} />
    <Composition id="DeckIntro" component={DeckIntro} durationInFrames={INTRO_END} fps={FPS} width={1920} height={1080} />
    <Composition id="DeckIntro2" component={DeckIntro2} durationInFrames={INTRO2_FRAMES} fps={FPS} width={1920} height={1080} />
    {Object.entries(CLIPS).map(([id, c]) => (
      <Composition key={id} id={`Deck-${id}`} component={DeckClip} durationInFrames={c.frames} fps={FPS} width={CLIP_W} height={CLIP_H} defaultProps={{ clip: id }} />
    ))}
    <Still id="Thumbnail" component={Thumbnail} width={1280} height={720} />
  </>
);
