import { INTERACTION } from '../config/gameConfig';
import { rayBox, type Box, type Vec3 } from '../core/math';
import type { PromptId } from '../story/ids';

export interface Interactable {
  /** Volume the player aims at. */
  readonly target: Box;
  /** Null while there is nothing to do with it. */
  readonly prompt: PromptId | null;
  interact(): void;
}

/** Finds the nearest usable thing under the crosshair and reports when that changes. */
export class InteractionSystem {
  private readonly items = new Set<Interactable>();
  private current: Interactable | null = null;
  private prompt: PromptId | null = null;

  constructor(private readonly onPrompt: (prompt: PromptId | null) => void) {}

  add(item: Interactable): () => void {
    this.items.add(item);
    return () => this.items.delete(item);
  }

  update(eye: Vec3, direction: Vec3): void {
    let nearest: Interactable | null = null;
    let distance: number = INTERACTION.reach;
    for (const item of this.items) {
      if (item.prompt === null) continue;
      const hit = rayBox(eye, direction, item.target, INTERACTION.padding);
      if (hit !== null && hit <= distance) {
        nearest = item;
        distance = hit;
      }
    }
    this.current = nearest;
    const prompt = nearest?.prompt ?? null;
    if (prompt === this.prompt) return;
    this.prompt = prompt;
    this.onPrompt(prompt);
  }

  interact(): void {
    this.current?.interact();
  }
}
