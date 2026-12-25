import { expect, test, type Page } from '@playwright/test';
import { ACHIEVEMENT_IDS, CHAPTER_IDS, DOCUMENT_IDS, ENDING_IDS, ITEM_IDS } from '../src/engine/story/ids';
import type { Locale } from '../src/ui/i18n/messages';
import { Bot } from './bot';
import { check, SHAPES } from './layout';

const RECORD = (chapter: string) => ({ version: 1, savedAt: 1_766_500_000_000, state: { chapter, flags: {}, inventory: [], documents: [], choices: {}, sanity: 71, place: { car: 'dining', x: 0, z: 0, yaw: 0 }, playSeconds: 3723 } });

for (const [shape, options] of Object.entries(SHAPES)) for (const locale of ['th', 'en', 'ja'] as const satisfies readonly Locale[]) {
  test.describe(`${shape} ${locale}`, () => {
    const { defaultBrowserType: _, ...context } = options as typeof options & { defaultBrowserType?: string };
    test.use(context);
    const touch = shape !== 'desktop';
    const shot = (page: Page, name: string): Promise<void> => check(page, `${shape}-${locale}-${name}`, touch);

    test('menus', async ({ page }) => {
      const bot = await Bot.open(page, { locale });
      await page.evaluate(([profile, saves]) => { localStorage.setItem('last-train.profile', profile!); localStorage.setItem('last-train.saves', saves!); }, [
        JSON.stringify({ chapters: CHAPTER_IDS, documents: DOCUMENT_IDS, endings: ENDING_IDS.slice(0, 3), achievements: ACHIEVEMENT_IDS.slice(0, 9) }),
        JSON.stringify({ auto: RECORD('ch2'), 1: RECORD('ch4') }),
      ]);
      await page.reload();
      await bot.phase('title');
      await expect(bot.button('menu.continue')).toBeVisible();
      await shot(page, 'title');
      await bot.button('menu.start').click();
      await shot(page, 'newgame');
      for (const view of ['chapters', 'saves', 'collection', 'achievements', 'settings']) {
        await page.goto(`#/${view}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await shot(page, view);
      }
      bot.healthy();
    });

    test('the trailer', async ({ page }) => {
      const bot = await Bot.open(page, { locale, newcomer: true });
      await expect(bot.button('trailer.play')).toBeVisible();
      await shot(page, 'trailer');
      await bot.button('trailer.skip').click();
      await expect(bot.button('menu.trailer')).toBeVisible();
      bot.healthy();
    });

    test('in the game', async ({ page }) => {
      const bot = await Bot.open(page, { locale });
      await bot.button('menu.start').click();
      await bot.phase('ready', 60_000);
      await shot(page, 'ready');
      await page.mouse.click(300, 200);
      await bot.phase('playing');
      await bot.stage((s) => { s.director.update = () => {}; });
      await shot(page, 'hud');
      await bot.look('a.machine');
      await shot(page, 'prompt');
      for (const puzzle of ['ticket', 'clock', 'bells'] as const) {
        await bot.stage((s, id) => s.story.open(id), puzzle);
        await shot(page, puzzle);
        await bot.button('common.close').click();
      }
      await bot.stage((s) => s.story.talk('oldwoman'));
      await shot(page, 'dialogue');
      await page.keyboard.press('KeyP');
      await bot.phase('paused');
      await shot(page, 'pause');
      await bot.button('pause.save').click();
      await shot(page, 'save');
      await bot.button('common.back').click();
      await bot.button('pause.resume').click();
      await bot.phase('modal');
      await bot.answer();
      await bot.stage((s, [items, papers]) => { s.story.state.inventory = items!.slice(0, 6); s.story.state.omamori = 3; s.story.state.documents = papers; s.story.changed(); s.story.openInventory(); }, [ITEM_IDS, DOCUMENT_IDS] as unknown as string[][]);
      await shot(page, 'inventory');
      await bot.button('common.close').first().click();
      for (const id of DOCUMENT_IDS) {
        await bot.stage((s, d) => s.story.read(d), id);
        await shot(page, `doc-${id}`);
        await bot.button('common.close').click();
      }
      await bot.stage((s) => s.story.end('secret'));
      await bot.phase('over');
      await page.waitForTimeout(400);
      await shot(page, 'ending');
      bot.healthy();
    });

    test('losing', async ({ page }) => {
      const bot = await Bot.open(page, { locale });
      await bot.newGame();
      await bot.stage((s) => s.story.calm(-100));
      await bot.phase('over');
      await page.waitForTimeout(500);
      await shot(page, 'gameover');
      await bot.button('over.retry').click();
      await bot.phase('ready', 60_000);
      expect(await bot.stage((s) => s.story.state.sanity)).toBeGreaterThanOrEqual(45);
      bot.healthy();
    });
  });
}
