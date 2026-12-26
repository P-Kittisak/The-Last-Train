import { smoothstep } from '../core/math';
import type { Side } from './layout';

/**
 * Lights that pass the windows, as plain data. The view outside (`WindowScenery`) paints them
 * from the same numbers, so what is seen going by and what sweeps through the carriage agree.
 */
export const TRACK_LAMP = { spacing: 170, speed: 17, x: 9.6, y: 2.4, share: 0.35, golden: 0.618034 } as const;
export const TUNNEL_LAMP = { spacing: 15, speed: 21, x: 3.5, y: 2 } as const;
/** Direction of the moon, per metre away from the train. */
export const MOON = { along: 0.25, up: 0.42, distance: 48 } as const;

export type OutsideView = 'forest' | 'sea' | 'tunnel';

export interface OutsideLight {
  kind: 'lamp' | 'moon' | 'tunnel';
  x: number;
  y: number;
  z: number;
  /** 0..1, always 0 at the moment one light takes over from another. */
  level: number;
}

const fract = (v: number): number => v - Math.floor(v);

/** Where the lamp of a row nearest to `z` is now. */
function nearest(z: number, time: number, row: { spacing: number; speed: number }, offset = 0): { z: number; cell: number } {
  const cell = Math.round((z - time * row.speed + offset) / row.spacing - 0.5);
  return { cell, z: (cell + 0.5) * row.spacing + time * row.speed - offset };
}

/** The lamps on the left stand half a gap further on. */
export const trackOffset = (side: Side): number => (side > 0 ? 0 : TRACK_LAMP.spacing / 2);

/** The one light outside that matters most to somebody at `z`. With `still`, nothing sweeps by. */
export function outsideLight(view: OutsideView, time: number, z: number, still: boolean): OutsideLight {
  if (view === 'tunnel') {
    const lamp = nearest(z, time, TUNNEL_LAMP);
    const level = still ? 0 : 1 - smoothstep(3.5, TUNNEL_LAMP.spacing / 2 - 0.3, Math.abs(lamp.z - z));
    return { kind: 'tunnel', x: TUNNEL_LAMP.x, y: TUNNEL_LAMP.y, z: lamp.z, level };
  }
  let clear = 1;
  if (view === 'forest' && !still) {
    for (const side of [1, -1] as const) {
      const lamp = nearest(z, time, TRACK_LAMP, trackOffset(side));
      if (fract(lamp.cell * TRACK_LAMP.golden) < TRACK_LAMP.share) continue;
      const away = Math.abs(lamp.z - z);
      if (away < 17) return { kind: 'lamp', x: side * TRACK_LAMP.x, y: TRACK_LAMP.y, z: lamp.z, level: 1 - smoothstep(8, 17, away) };
      clear = Math.min(clear, smoothstep(17, 30, away));
    }
    // Treetops pass in front of the moon.
    clear *= 0.55 + 0.45 * Math.sin(time * 1.9) * Math.sin(time * 0.83 + 1);
  }
  const { along, up, distance } = MOON;
  return { kind: 'moon', x: 2.6 + distance, y: 1.4 + up * distance, z: z + along * distance, level: clear * (view === 'sea' ? 1 : 0.6) };
}
