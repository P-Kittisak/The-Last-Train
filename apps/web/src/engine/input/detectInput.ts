import type { InputMode } from './types';

export interface InputCapabilities {
  coarsePointer: boolean;
  finePointer: boolean;
  touchPoints: number;
}

export function readCapabilities(): InputCapabilities {
  return {
    coarsePointer: matchMedia('(pointer: coarse)').matches,
    finePointer: matchMedia('(any-pointer: fine)').matches,
    touchPoints: navigator.maxTouchPoints,
  };
}

/**
 * Picks the starting controller. A touch laptop reports a fine primary pointer and starts
 * on desktop controls; InputManager still switches the moment the other device is used.
 */
export function detectInputMode(caps: InputCapabilities): InputMode {
  if (caps.coarsePointer) return 'touch';
  return caps.touchPoints > 0 && !caps.finePointer ? 'touch' : 'desktop';
}
