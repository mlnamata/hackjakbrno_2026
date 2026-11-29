import React from 'react';
import { ShotKey } from '../timeline';
import { Secure } from './Secure';
import { Ch1, Ch2, Ch3, Ch4, Ch5, Ch6 } from './Chapters';

export type SceneProps = { f: number; dur: number };
export const SCENES: Partial<Record<ShotKey, React.FC<SceneProps>>> = { ch1: Ch1, ch2: Ch2, ch3: Ch3, ch4: Ch4, ch5: Ch5, ch6: Ch6, ch7: Secure };
