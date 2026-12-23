/** How the moving train rocks. Shared by the camera and hanging straps so they agree. */
export function trainSway(time: number): { roll: number; x: number; y: number } {
  const slow = Math.sin(time * 1.1) * 0.6 + Math.sin(time * 1.73 + 1.2) * 0.4;
  const fast = Math.sin(time * 6.3) * Math.sin(time * 0.7) * 0.5;
  return { roll: slow * 0.006 + fast * 0.0012, x: slow * 0.008, y: railJoint(time) * 0.006 };
}

/** The double knock of wheels crossing a rail joint: a short dip twice per beat. */
export function railJoint(time: number): number {
  const beat = time % 1.35;
  const knock = (at: number): number => (beat < at ? 0 : Math.exp(-(beat - at) * 16) * Math.sin((beat - at) * 40));
  return knock(0) + knock(0.2) * 0.8;
}

export type LampFault = 'steady' | 'dim' | 'flicker' | 'dead';

const hash = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** Brightness 0..1 of a lamp. Without `animated`, faulty lamps hold a constant level. */
export function lampLevel(fault: LampFault, seed: number, time: number, animated: boolean): number {
  switch (fault) {
    case 'dead':
      return 0;
    case 'dim':
      return animated ? 0.42 + 0.05 * Math.sin(time * 2.1 + seed) : 0.42;
    case 'steady':
      return animated ? 0.96 + 0.04 * Math.sin(time * 9 + seed * 3) : 1;
    case 'flicker': {
      if (!animated) return 0.5;
      // Mostly on, with irregular bursts where the tube fails to strike.
      const failing = hash(Math.floor(time * 0.9) + seed * 17) > 0.55;
      if (!failing) return 0.9;
      return hash(Math.floor(time * 13) + seed * 31) > 0.5 ? 0.75 : 0.06;
    }
  }
}
