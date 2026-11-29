import React from 'react';
import { Composition, Still } from 'remotion';
import { Main } from './Main';
import { Thumbnail } from './Thumbnail';
import { DeckIntro, INTRO_FRAMES } from './Intro';
import { CLIPS, CLIP_H, CLIP_W, DeckClip } from './DeckClips';
import { FPS, TOTAL } from './timeline';
import { IPAD_FPS, IPAD_FRAMES, IPAD_H, IPAD_W, IpadForm } from './Ipad';


export const Root: React.FC = () => (
  <>
    <Composition id="Cinematic" component={Main} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080}
      defaultProps={{ bgm: true, captions: true }} />
    <Composition id="DeckIntro" component={DeckIntro} durationInFrames={INTRO_FRAMES} fps={FPS} width={1920} height={1080} />
    {Object.entries(CLIPS).map(([id, c]) => (
      <Composition key={id} id={`Deck-${id}`} component={DeckClip} durationInFrames={c.frames} fps={FPS} width={CLIP_W} height={CLIP_H} defaultProps={{ clip: id }} />
    ))}
    <Composition id="IpadForm" component={IpadForm} durationInFrames={IPAD_FRAMES} fps={IPAD_FPS} width={IPAD_W} height={IPAD_H} />
    <Still id="Thumbnail" component={Thumbnail} width={1280} height={720} />
  </>
);
