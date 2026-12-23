import { expect, test } from '@playwright/test';
import type { ChapterId } from '../src/engine/story/ids';
import { Bot } from './bot';

/** Every chapter is played on its own, so they can run side by side. Each one ends where the next begins. */
const CHAPTERS: readonly [id: ChapterId, next: ChapterId, play: (bot: Bot) => Promise<unknown>][] = [
  ['prologue', 'ch1', (bot) => bot.prologue()],
  ['ch1', 'ch2', (bot) => bot.noShadows()],
  ['ch2', 'ch3', (bot) => bot.dining()],
  ['ch3', 'ch4', (bot) => bot.storage()],
  ['ch4', 'ch5', (bot) => bot.medical()],
];

for (const [id, next, play] of CHAPTERS) {
  test(`${id} can be played through to ${next}`, async ({ page }) => {
    const bot = await Bot.open(page);
    await (id === 'prologue' ? bot.newGame() : bot.startAt(id));
    await play(bot);
    expect(await bot.stage((s) => s.story.state.chapter)).toBe(next);
    await expect(page.getByText(bot.t(`chapter.${next}.name`), { exact: true })).toBeVisible();
    bot.healthy();
  });
}

test('ch5: the run forward, and the carriage that repeats until the torch is out', async ({ page }) => {
  const bot = await Bot.open(page);
  await bot.startAt('ch5');
  await bot.lastCar();

  await page.keyboard.press('KeyF');
  await bot.approach('passengerB.front');
  await bot.interact();
  await expect(page.getByText(bot.t('notice.loop'))).toBeVisible();
  expect(await bot.stage((s) => s.story.state.place.car)).toBe('passengerB');

  await page.keyboard.press('KeyF');
  await bot.through('passengerB.front', 'passengerA');
  expect(await bot.has('loopBroken')).toBe(true);
  await bot.through('passengerA.front', 'firstClass');
  expect(await bot.stage((s) => s.story.state.chapter)).toBe('finale');
  bot.healthy();
});

for (const [reply, ending, knowsAll] of [
  ['final.brake', 'normal', false],
  ['final.seat', 'bad', false],
  ['final.name', 'true', true],
  ['final.cap', 'secret', true],
] as const) {
  test(`the ${ending} ending`, async ({ page }) => {
    const bot = await Bot.open(page);
    await bot.startAt('finale', knowsAll);
    if (knowsAll) await bot.stage((s) => s.story.set('combReturned'));
    await bot.cab(reply, ending);
    // What was reached is kept.
    await bot.button('ending.again').click();
    await bot.button('menu.achievements').click();
    await expect(page.locator('main, section').getByText(bot.t(`achievement.end_${ending}`), { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('last-train.profile')!).endings)).toEqual([ending]);
    bot.healthy();
  });
}
