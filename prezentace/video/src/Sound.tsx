import React from 'react';
import { Audio, Sequence, interpolate, staticFile } from 'remotion';
import { TOTAL } from './timeline';
import { SFX } from './sfx';

// Společné zesílení celé stopy: první render měl špičku −7 dBFS a RMS −22,8 dBFS, ×1,9 ≈ +5,6 dB (špička ~−1,5 dBFS).
const MASTER = 1.9;

export const SoundTrack: React.FC<{ bgm: boolean }> = ({ bgm }) => (
  <>
    {/* dech a přístroj PAP pod cold openem (soubor 14 s, sám se dotáhne pod titul) */}
    <Sequence from={0} durationInFrames={14 * 30}>
      <Audio src={staticFile('audio/breath.mp3')} volume={0.9 * MASTER} />
    </Sequence>
    {bgm ? (
      <Audio src={staticFile('audio/music.mp3')}
        volume={(f) => interpolate(f, [0, TOTAL - 30, TOTAL], [0.42 * MASTER, 0.42 * MASTER, 0], { extrapolateRight: 'clamp' })} />
    ) : null}
    {SFX.map((s, i) => (
      <Sequence key={i} from={Math.max(0, s.from)} durationInFrames={s.dur ?? 90}>
        <Audio src={staticFile(`audio/sfx/${s.src}`)} volume={s.volume * MASTER} />
      </Sequence>
    ))}
  </>
);
