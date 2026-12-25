import { expect, test, type Page } from '@playwright/test';
import { Bot } from './bot';

const film = (page: Page) => page.locator('video');
/** Chromium without Chrome's licences, and WebKit on Windows, cannot show this kind of film. */
const plays = (page: Page): Promise<boolean> => page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.64001f, mp4a.40.2"') !== '');

test('a newcomer is offered the trailer once, and can watch it again', async ({ page }) => {
  const bot = await Bot.open(page, { newcomer: true, locale: 'th' });
  test.skip(!(await plays(page)), 'This browser cannot show the film');
  // Nothing sounds before the player says so.
  await expect(bot.button('trailer.play')).toBeFocused();
  expect(await film(page).evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await bot.button('trailer.play').click();
  await expect(page.getByText(bot.t('trailer.date'))).toBeVisible();
  expect(await film(page).evaluate((v: HTMLVideoElement) => ({ quiet: v.muted, loud: v.volume }))).toEqual({ quiet: false, loud: 0.8 });
  // The train behind it rests.
  expect(await page.evaluate(() => (window as any).__game.covered)).toBe(true);
  await film(page).evaluate((v: HTMLVideoElement) => void (v.currentTime = 51));
  await expect(page.getByText('The Last')).toBeVisible();
  // When it is over the menu follows by itself.
  await film(page).evaluate((v: HTMLVideoElement) => void (v.currentTime = 57.5));
  await expect(bot.button('menu.start')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__game.covered)).toBe(false);

  await page.reload();
  await expect(bot.button('menu.start')).toBeVisible();
  await expect(film(page)).toHaveCount(0);
  await bot.button('menu.trailer').click();
  await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0.3);
  // Reached by keyboard as well.
  await page.keyboard.press('Tab');
  await expect(bot.button('trailer.skip')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(bot.button('menu.start')).toBeVisible();
  bot.healthy();
});

test('when the film cannot be loaded the trailer says so and the game goes on', async ({ page }) => {
  const bot = await Bot.open(page, {});
  await bot.button('menu.trailer').click();
  // WebKit loads films past the network that a test controls, so the address is broken instead.
  await film(page).evaluate((v: HTMLVideoElement) => void (v.src = 'video/gone.mp4'));
  await expect(page.getByRole('alert')).toHaveText(bot.t('trailer.error'));
  await bot.button('common.back').click();
  await expect(bot.button('menu.start')).toBeVisible();
});
