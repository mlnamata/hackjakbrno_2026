import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { C, FONT, useFonts } from './theme';
import { CaptionBox, setView } from './kit';
import { CAPTIONS, CHAPTERS, SHOTS, ShotKey, capFrom, capTo } from './timeline';
import { ChapterCard, ColdOpen, Outro, Title } from './scenes/Brand';
import { SoundTrack } from './Sound';
import { SCENES } from './scenes';

const Local: React.FC<{ shot: ShotKey; render: (f: number, dur: number) => React.ReactNode }> = ({ shot, render }) => {
  const f = useCurrentFrame();
  return <>{render(f, SHOTS[shot].dur)}</>;
};

const Placeholder: React.FC<{ label: string }> = ({ label }) => (
  <AbsoluteFill style={{ background: C.primarySoft, alignItems: 'center', justifyContent: 'center', fontFamily: FONT, fontSize: 60, color: C.muted }}>{label}</AbsoluteFill>
);

export const Main: React.FC<{ bgm: boolean; captions: boolean }> = ({ bgm, captions }) => {
  setView(1920, 1080);
  useFonts();
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.dark }}>
      <Sequence from={SHOTS.cold.from} durationInFrames={SHOTS.cold.dur}><Local shot="cold" render={(f) => <ColdOpen f={f} />} /></Sequence>
      <Sequence from={SHOTS.title.from} durationInFrames={SHOTS.title.dur}><Local shot="title" render={(f, d) => <Title f={f} dur={d} />} /></Sequence>
      {CHAPTERS.map((c) => {
        const Scene = SCENES[c.shot];
        return (
          <Sequence key={c.shot} from={SHOTS[c.shot].from} durationInFrames={SHOTS[c.shot].dur}>
            <Local shot={c.shot} render={(f, d) => (
              <>
                {Scene ? <Scene f={f} dur={d} /> : <Placeholder label={c.title} />}
                <ChapterCard f={f} n={c.n} title={c.title} />
              </>
            )} />
          </Sequence>
        );
      })}
      <Sequence from={SHOTS.outro.from} durationInFrames={SHOTS.outro.dur}><Local shot="outro" render={(f, d) => <Outro f={f} dur={d} />} /></Sequence>
      {captions ? CAPTIONS.filter((c) => c.burn !== false).map((c, i) => <CaptionBox key={i} text={c.cz} f={frame} a={capFrom(c)} b={capTo(c)} />) : null}
      <SoundTrack bgm={bgm} />
    </AbsoluteFill>
  );
};
