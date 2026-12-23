import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { growStrands } from '../src/engine/render/hair';

type Hair = Parameters<typeof growStrands>[0];
interface GltfJson { nodes: { name?: string; extras?: { hair?: Hair } }[] }
const FOLDER = new URL('../public/models/', import.meta.url);
const BONES = ['root', 'hips', 'chest', 'neck', 'head'];

function hairIn(file: string): Hair | undefined {
  const bytes = readFileSync(new URL(file, FOLDER));
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as GltfJson;
  return json.nodes.find((n) => n.name === 'near')?.extras?.hair;
}

describe('hair', () => {
  const people = readdirSync(FOLDER).filter((f) => f.startsWith('person_'));
  const haired = people.flatMap((f) => { const hair = hairIn(f); return hair ? [[f, hair] as const] : []; });
  let hair: Hair;
  beforeAll(() => { hair = haired.find(([f]) => f.includes('schoolgirl'))![1]; });

  it('comes with everybody but the conductor, who wears a cap', () => {
    expect(people.filter((f) => !haired.some(([name]) => name === f))).toEqual(['person_conductor.glb']);
    for (const [, h] of haired) expect(atob(h.data)).toHaveLength(h.counts.reduce((a, b) => a + b, 0) * 14);
  });

  it('is drawn as so many single hairs for each lock', () => {
    const [few, many] = [growStrands(hair, 2, BONES), growStrands(hair, 6, BONES)];
    expect(many.index!.count).toBe(few.index!.count * 3);
    expect(Math.max(...Array.from(many.index!.array).slice(-600))).toBeLessThan(many.attributes.position!.count);
  });

  it('stays near the head it grew on', () => {
    const position = growStrands(hair, 3, BONES).attributes.position!;
    for (let i = 0; i < position.count; i++) {
      expect(Number.isFinite(position.getY(i))).toBe(true);
      if (Math.hypot(position.getX(i), position.getZ(i)) > 0.45 || position.getY(i) > 1.8) throw new Error(`Hair ${i} is far off`);
    }
  });

  it('moves with head, neck and chest, in full', () => {
    const { skinIndex, skinWeight } = growStrands(hair, 1, BONES).attributes;
    for (let i = 0; i < skinIndex!.count; i++) {
      if ([skinIndex!.getX(i), skinIndex!.getY(i), skinIndex!.getZ(i)].join() !== '4,3,2') throw new Error('Wrong bones');
      if (Math.abs(skinWeight!.getX(i) + skinWeight!.getY(i) + skinWeight!.getZ(i) - 1) > 0.01) throw new Error('Weights do not add up');
    }
  });

  it('looks the same every time', () => expect(growStrands(hair, 1, BONES).attributes.position!.array).toEqual(growStrands(hair, 1, BONES).attributes.position!.array));
});
