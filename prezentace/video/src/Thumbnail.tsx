// Náhled pro YouTube (1280×720): logo + plný noční pás + „Bez přepisování.“
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { C, FONT, useFonts } from './theme';
import { NightStrip } from './kit';
import { Symbol } from './scenes/Brand';

export const Thumbnail: React.FC = () => {
  useFonts();
  return (
  <AbsoluteFill style={{ background: C.dark, alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 44 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 26 }}>
        <Symbol f={200} size={110} />
        <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 100, color: '#fff', letterSpacing: -2 }}>ClinicFlow</div>
      </div>
      <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 92, color: C.darkPrimary, letterSpacing: -1 }}>Bez přepisování.</div>
      <NightStrip lit={30} f={200} at={0} cell={22} gap={6} />
    </div>
  </AbsoluteFill>

  );
};
