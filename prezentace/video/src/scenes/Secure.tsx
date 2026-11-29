// Kapitola 7: schéma provozu v nemocnici (ručně kreslené, barvy aplikace, bez glow).
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { C, EASE_OUT, FONT, MONO } from '../theme';
import { ramp } from '../kit';
import type { SceneProps } from '.';

const A = 46; // začátek po kartě

const Node: React.FC<{ x: number; y: number; w: number; h: number; k: number; children: React.ReactNode }> = ({ x, y, w, h, k, children }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, border: `2px solid ${C.darkLine}`, borderRadius: 16, background: '#16213A',
    opacity: k, transform: `translateY(${(1 - k) * 18}px)`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, fontFamily: FONT, color: '#fff' }}>
    {children}
  </div>
);

// Obecný server v nemocnici (tři jednotky v racku), bez vazby na konkrétní hardware.
const Server: React.FC<{ f: number }> = ({ f }) => (
  <svg width={250} height={170} viewBox="0 0 250 170">
    {[0, 1, 2].map((i) => (
      <g key={i} transform={`translate(0 ${i * 56})`}>
        <rect x={3} y={3} width={244} height={46} rx={9} fill="#1A2B4A" stroke={C.darkPrimary} strokeWidth={3} />
        {[0, 1, 2, 3, 4].map((j) => <rect key={j} x={22 + j * 14} y={16} width={6} height={20} rx={2} fill="#2A3A58" />)}
        <rect x={118} y={22} width={70} height={8} rx={4} fill="#2A3A58" />
        {/* kontrolky: pomalé střídavé blikání, deterministické podle snímku */}
        <circle cx={212} cy={26} r={6} fill={Math.floor((f + i * 11) / 18) % 3 === 0 ? '#7FD3A4' : C.ok} />
        <circle cx={230} cy={26} r={6} fill={C.darkPrimary} opacity={0.7} />
      </g>
    ))}
  </svg>
);

const Devices: React.FC = () => (
  <svg width={220} height={140} viewBox="0 0 220 140">
    <rect x={4} y={10} width={130} height={92} rx={8} fill="none" stroke={C.darkPrimary} strokeWidth={4} />
    <rect x={56} y={102} width={26} height={18} fill={C.darkPrimary} />
    <rect x={38} y={120} width={62} height={6} rx={3} fill={C.darkPrimary} />
    <rect x={146} y={34} width={70} height={100} rx={10} fill={C.dark} stroke={C.darkPrimary} strokeWidth={4} />
    <circle cx={181} cy={124} r={3} fill={C.darkPrimary} />
  </svg>
);

/** čára se nakreslí od a do b, po nakreslení po ní jezdí datové tečky */
const Flow: React.FC<{ d: string; f: number; at: number }> = ({ d, f, at }) => {
  const k = ramp(f, at, at + 26);
  return (
    <g>
      <path d={d} fill="none" stroke={C.darkPrimary} strokeWidth={4} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - k} />
      {k >= 1 ? [0, 1, 2].map((i) => {
        const t = (((f - at - 26) / 60 + i / 3) % 1 + 1) % 1;
        return <circle key={i} r={7} fill="#fff" style={{ offsetPath: `path('${d}')`, offsetDistance: `${t * 100}%` } as React.CSSProperties} opacity={Math.sin(Math.PI * t)} />;
      }) : null}
    </g>
  );
};

export const Secure: React.FC<SceneProps> = ({ f }) => {
  const border = ramp(f, A, A + 34);
  const n1 = ramp(f, A + 16, A + 34, 0, 1, EASE_OUT);
  const n2 = ramp(f, A + 30, A + 48, 0, 1, EASE_OUT);
  const n3 = ramp(f, A + 44, A + 62, 0, 1, EASE_OUT);
  const badges = ramp(f, 232, 250, 0, 1, EASE_OUT);
  const badges2 = ramp(f, 250, 268, 0, 1, EASE_OUT);
  return (
    <AbsoluteFill style={{ background: C.dark }}>
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        <rect x={130} y={110} width={1660} height={700} rx={28} fill="none" stroke={C.darkPrimary} strokeWidth={3} strokeDasharray="14 12"
          pathLength={1000} style={{ strokeDashoffset: 0 }} opacity={border} />
        <Flow d="M 600 400 L 770 400" f={f} at={A + 60} />
        <Flow d="M 1150 370 C 1230 370, 1230 300, 1300 300" f={f} at={A + 76} />
        <Flow d="M 1150 430 C 1230 430, 1230 500, 1300 500" f={f} at={A + 84} />
      </svg>
      <div style={{ position: 'absolute', left: 170, top: 134, fontFamily: MONO, fontSize: 30, letterSpacing: 4, color: C.darkPrimary, opacity: border }}>SÍŤ NEMOCNICE</div>

      <Node x={220} y={250} w={380} h={300} k={n1}>
        <Devices />
        <div style={{ fontSize: 34, fontWeight: 600, textAlign: 'center', lineHeight: 1.2 }}>Tablet a web<br />personálu</div>
      </Node>
      <Node x={770} y={210} w={380} h={380} k={n2}>
        <Server f={f} />
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 38, fontWeight: 700 }}>Server v nemocnici</div>
          <div style={{ fontSize: 30, color: '#AFC0E0', marginTop: 8, lineHeight: 1.3 }}>InterSystems IRIS<br />FHIR R4</div>
        </div>
      </Node>
      <div style={{ position: 'absolute', left: 1300, top: 220, width: 420, opacity: n3, transform: `translateY(${(1 - n3) * 18}px)`, fontFamily: FONT, color: '#fff' }}>
        <div style={{ fontFamily: MONO, fontSize: 26, letterSpacing: 3, color: C.darkPrimary, marginBottom: 16 }}>KONEKTORY</div>
        {[['NIS-A', 'HL7 v2 · dnešní AMIS'], ['NIS-B', 'FHIR · budoucí systém']].map(([a, b], i) => (
          <div key={a} style={{ border: `2px solid ${C.darkLine}`, borderRadius: 14, background: '#16213A', padding: '20px 26px', marginTop: i ? 76 : 0 }}>
            <div style={{ fontSize: 36, fontWeight: 700 }}>{a}</div>
            <div style={{ fontSize: 28, color: '#AFC0E0', marginTop: 4 }}>{b}</div>
          </div>
        ))}
      </div>

      <div style={{ position: 'absolute', left: 220, right: 200, top: 640, display: 'flex', gap: 30, fontFamily: FONT }}>
        <div style={{ flex: 1, border: `2px solid ${C.ok}`, borderRadius: 14, padding: '18px 26px', background: '#10291F', opacity: badges, transform: `translateY(${(1 - badges) * 14}px)` }}>
          <div style={{ fontSize: 32, fontWeight: 700, color: '#7FD3A4' }}>Klinické výpočty: ověřený kód s testy</div>
          <div style={{ fontFamily: MONO, fontSize: 26, color: '#BFE5CF', marginTop: 6 }}>ESS · BMI · tíže OSA podle AHI · adherence k PAP</div>
        </div>
        <div style={{ flex: 1, border: `2px dashed #A98BEA`, borderRadius: 14, padding: '18px 26px', background: '#21193A', opacity: badges2, transform: `translateY(${(1 - badges2) * 14}px)` }}>
          <div style={{ fontSize: 32, fontWeight: 700, color: '#C9B5F5' }}>AI: jen návrh</div>
          <div style={{ fontSize: 26, color: '#DCD0F7', marginTop: 6 }}>do záznamu až po potvrzení lékařem</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
