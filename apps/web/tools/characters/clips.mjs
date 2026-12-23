// The skeleton shared by everybody, and how it moves.
import { abs, atan2, cos, max, PI, sin } from './math.mjs';

/** name: parent */
export const BONES = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR', jaw: 'head',
};
export const NAMES = Object.keys(BONES);

export const quat = (x = 0, y = 0, z = 0) => {
  const [cx, sx, cy, sy, cz, sz] = [cos(x / 2), sin(x / 2), cos(y / 2), sin(y / 2), cos(z / 2), sin(z / 2)];
  return [sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz];
};
const breathe = (t, a = 1) => ({ spine: [0.015 * sin(t) * a, 0, 0], chest: [0.02 * sin(t + 0.3) * a, 0, 0] });
const merge = (...sets) => { const o = {}; for (const s of sets) for (const [k, v] of Object.entries(s)) o[k] = (o[k] ?? [0, 0, 0]).map((x, i) => x + v[i]); return o; };

/**
 * clip: [seconds, pose(phase 0..2π) -> { bones, lift }]; every clip loops.
 * jaw: { rest, scream } in radians; bulk: how far the clothes keep the arms from the body.
 */
export function clipsFor(J, { jaw = { rest: 0, scream: 0.1 }, bulk = 0.13 } = {}) {
  // The base mesh stands with its arms and legs apart; undo both before posing.
  const A = atan2(J.foreR[0] - J.armR[0], J.armR[1] - J.foreR[1]) - bulk;
  const L = atan2(J.footR[0] - J.thighR[0], J.thighR[1] - J.footR[1]) - 0.03;
  const straight = { thighL: [0, 0, L], thighR: [0, 0, -L], footL: [0, 0, -L], footR: [0, 0, L] };
  const hang = merge(straight, { armL: [0, 0, A], armR: [0, 0, -A] });
  const seat = 0.42 + 0.055 + 0.03 * J.hips[1]; const shin = J.shinR[1];
  return {
    idle: [4, (t) => ({ bones: merge(hang, breathe(t), { head: [0.1 + 0.02 * sin(t + 1), 0.03 * sin(t), 0], foreL: [-0.14, 0, 0], foreR: [-0.14, 0, 0], jaw: [jaw.rest * (1 + 0.12 * sin(2 * t)), 0, 0] }), lift: 0 })],
    walk: [1.15, (t) => ({
      bones: merge(hang, {
        thighL: [-0.42 * sin(t) - 0.04, 0, 0], thighR: [0.42 * sin(t) - 0.04, 0, 0], shinL: [0.12 + 0.62 * max(0, cos(t)), 0, 0], shinR: [0.12 + 0.62 * max(0, -cos(t)), 0, 0],
        footL: [0.1 * sin(t), 0, 0], footR: [-0.1 * sin(t), 0, 0], armL: [0.3 * sin(t), 0, 0], armR: [-0.3 * sin(t), 0, 0], foreL: [-0.28, 0, 0], foreR: [-0.28, 0, 0],
        hips: [0.03, 0.07 * sin(t), 0.02 * cos(t)], chest: [0.05, -0.1 * sin(t), 0], head: [0.08, 0.03 * sin(t), 0], jaw: [jaw.rest * (1.1 + 0.3 * sin(2 * t)), 0, 0],
      }), lift: -0.018 + 0.014 * cos(2 * t),
    })],
    sit: [5, (t) => ({
      bones: merge(hang, breathe(t, 1.4), {
        hips: [-0.06, 0, 0], spine: [0.1, 0, 0], chest: [0.12, 0, 0], neck: [0.2, 0, 0], head: [0.4 + 0.02 * sin(t), 0, 0],
        thighL: [-1.5, 0, 0], thighR: [-1.5, 0, 0], shinL: [1.5, 0, 0], shinR: [1.5, 0, 0], footL: [0.05, 0, 0], footR: [0.05, 0, 0],
        armL: [-0.42, 0, 0.0], armR: [-0.42, 0, 0], foreL: [-0.86, 0, 0.34], foreR: [-0.86, 0, -0.34], jaw: [jaw.rest * 0.7, 0, 0],
      }), lift: seat - J.hips[1] + max(0, shin - 0.46) * 0.6,
    })],
    reach: [0.9, (t) => ({
      bones: merge(straight, breathe(t * 2, 2), {
        hips: [0.12, 0, 0], chest: [0.18, 0.08 * sin(t), 0], head: [-0.1, 0.1 * sin(2 * t), 0.18],
        armL: [-1.35 + 0.1 * sin(2 * t), 0.15, A + bulk], armR: [-1.4 - 0.1 * sin(2 * t), -0.15, -A - bulk], foreL: [-0.4, 0, 0], foreR: [-0.35, 0, 0], handL: [0.3, 0, 0], handR: [0.35, 0, 0],
        thighL: [-0.35, 0, 0], shinL: [0.4, 0, 0], thighR: [0.15, 0, 0], shinR: [0.2, 0, 0], jaw: [jaw.scream * (0.86 + 0.14 * sin(5 * t)), 0.02 * sin(4 * t), 0],
      }), lift: -0.03,
    })],
    weep: [3.2, (t) => ({
      bones: merge(hang, breathe(t * 2, 2.4), {
        spine: [0.16, 0, 0], chest: [0.16 + 0.03 * sin(3 * t), 0, 0], neck: [0.25, 0, 0], head: [0.5, 0, 0],
        armL: [-0.75, 0, 0.1], armR: [-0.75, 0, -0.1], foreL: [-1.95, 0, 0.3], foreR: [-1.95, 0, -0.3], jaw: [jaw.rest + 0.05 * abs(sin(3 * t)), 0, 0],
      }), lift: 0,
    })],
  };
}
export const TAU = 2 * PI;
