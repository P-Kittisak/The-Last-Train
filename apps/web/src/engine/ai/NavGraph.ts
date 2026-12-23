import { CAR, type DoorId, type TrainLayout } from '../world/layout';

export interface Spot {
  x: number;
  z: number;
}

export interface NavNode extends Spot {
  car: string;
}

interface Edge {
  to: number;
  cost: number;
  door: DoorId | null;
}

export interface PathStep extends Spot {
  /** A door that has to be open before taking this step. */
  door: DoorId | null;
}

const AISLE = [-8.4, -5.6, -2.8, 0, 2.8, 5.6, 8.4] as const;

/** Walkable points of the whole train: down every aisle and through every pair of doors. */
export class NavGraph {
  readonly nodes: NavNode[] = [];
  private readonly edges: Edge[][] = [];

  constructor(layout: TrainLayout) {
    layout.cars.forEach((car, i) => {
      const first = this.nodes.length;
      for (const z of AISLE) this.add({ x: 0, z: car.z + z, car: car.id });
      for (let n = first; n < this.nodes.length - 1; n++) this.link(n, n + 1, null);
      const behind = layout.cars[i - 1];
      if (!behind) return;
      // Carriages are listed from the back of the train to the front.
      const rearEnd = this.nodes.length - 1;
      const passage = this.add({ x: 0, z: car.z + CAR.length / 2 + CAR.wall + CAR.gangway / 2, car: car.id });
      this.link(rearEnd, passage, `${car.id}.rear`);
      this.link(passage, this.nearest({ x: 0, z: behind.z - 8.4 }, behind.id), `${behind.id}.front`);
    });
  }

  nearest(spot: Spot, car?: string): number {
    let best = 0;
    let distance = Infinity;
    this.nodes.forEach((node, i) => {
      if (car !== undefined && node.car !== car) return;
      const d = Math.hypot(node.x - spot.x, node.z - spot.z);
      if (d < distance) [best, distance] = [i, d];
    });
    return best;
  }

  inCar(car: string): NavNode[] {
    return this.nodes.filter((n) => n.car === car);
  }

  /** A* from one place to another. Null when every way is shut. */
  path(from: Spot, to: Spot, blocked: (door: DoorId) => boolean): PathStep[] | null {
    const start = this.nearest(from);
    const goal = this.nearest(to);
    const target = this.nodes[goal]!;
    const estimate = (n: number): number => Math.hypot(this.nodes[n]!.x - target.x, this.nodes[n]!.z - target.z);
    const cost = new Map<number, number>([[start, 0]]);
    const came = new Map<number, { from: number; door: DoorId | null }>();
    const open = new Set([start]);
    while (open.size > 0) {
      let current = -1;
      let best = Infinity;
      for (const n of open) {
        const f = cost.get(n)! + estimate(n);
        if (f < best) [current, best] = [n, f];
      }
      if (current === goal) break;
      open.delete(current);
      for (const edge of this.edges[current]!) {
        if (edge.door && blocked(edge.door)) continue;
        const next = cost.get(current)! + edge.cost;
        if (next >= (cost.get(edge.to) ?? Infinity)) continue;
        cost.set(edge.to, next);
        came.set(edge.to, { from: current, door: edge.door });
        open.add(edge.to);
      }
    }
    if (!cost.has(goal)) return null;
    const steps: PathStep[] = [];
    for (let n = goal; n !== start; ) {
      const link = came.get(n)!;
      steps.unshift({ x: this.nodes[n]!.x, z: this.nodes[n]!.z, door: link.door });
      n = link.from;
    }
    // Never walk back to a grid point that is already behind, nor past the goal to the one beyond it.
    const begin = this.nodes[start]!;
    const first = steps[0];
    if (first && Math.sign(first.z - begin.z) !== Math.sign(from.z - begin.z)) steps.unshift({ x: begin.x, z: begin.z, door: null });
    const last = steps[steps.length - 1];
    const before = steps[steps.length - 2] ?? from;
    if (last && !last.door && (to.z - before.z) * (to.z - last.z) <= 0) steps.pop();
    // The last stretch leaves the grid for the exact place.
    steps.push({ x: to.x, z: to.z, door: null });
    return steps;
  }

  private add(node: NavNode): number {
    this.edges.push([]);
    return this.nodes.push(node) - 1;
  }

  private link(a: number, b: number, door: DoorId | null): void {
    const cost = Math.hypot(this.nodes[a]!.x - this.nodes[b]!.x, this.nodes[a]!.z - this.nodes[b]!.z);
    this.edges[a]!.push({ to: b, cost, door });
    this.edges[b]!.push({ to: a, cost, door });
  }
}
