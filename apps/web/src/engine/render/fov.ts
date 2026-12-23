import { VIEW } from '../config/gameConfig';
import { clamp } from '../core/math';

const RAD = Math.PI / 180;

/** Vertical FOV that keeps the carriage readable on a phone held upright. */
export function verticalFov(preferred: number, aspect: number): number {
  const needed = (2 * Math.atan(Math.tan((VIEW.minHorizontalFov * RAD) / 2) / aspect)) / RAD;
  return clamp(Math.max(preferred, needed), 30, VIEW.maxVerticalFov);
}
