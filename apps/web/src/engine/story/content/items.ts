import type { ItemCategory, ItemId } from '../ids';
import type { StoryContext } from '../Story';

export const OMAMORI_CHARGES = 3;
const OMAMORI_CALM = 40;

export interface ItemRule {
  category: ItemCategory;
  /** Direct use from the bag. Returns false when it would be wasted. */
  use?(ctx: StoryContext & { state: { omamori: number } }): boolean;
}

export const ITEMS: Readonly<Record<ItemId, ItemRule>> = {
  ticket: { category: 'key' },
  omamori: {
    category: 'charm',
    use(ctx) {
      if (ctx.state.sanity >= 100 || ctx.state.omamori <= 0) return false;
      ctx.state.omamori--;
      ctx.calm(OMAMORI_CALM);
      ctx.set('usedOmamori');
      ctx.sound('bell');
      if (ctx.state.omamori === 0) ctx.take('omamori');
      return true;
    },
  },
  fuse: { category: 'tool' },
  storage_key: { category: 'key' },
  comb: { category: 'keepsake' },
  music_cylinder: { category: 'tool' },
  crew_key: { category: 'key' },
};
