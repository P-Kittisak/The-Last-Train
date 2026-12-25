import { expect, test, type Page } from '@playwright/test';
import { MESSAGES, type Locale, type MessageKey } from '../../src/ui/i18n/messages';
import { check, SHAPES } from '../layout';

const t = (key: MessageKey): string => MESSAGES.en[key];
const press = (page: Page, key: MessageKey): Promise<void> => page.getByRole('button', { name: t(key), exact: true }).click();

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => {
    if (location.protocol === 'about:') return;
    localStorage.setItem('last-train.settings.v1', JSON.stringify({ locale: 'en', quality: 'low' }));
    localStorage.setItem('last-train.trailer', 'seen');
  });
  await page.goto('');
  return errors;
}

test('is played without a network once it has been loaded', async ({ page, context }) => {
  const errors = await open(page);
  await press(page, 'menu.start');
  await expect(page.getByText(t('ready.click'))).toBeVisible({ timeout: 60_000 });
  // Everything that was loaded has to arrive in the cache.
  await expect.poll(() => page.evaluate(async () => {
    const kept = (await (await caches.open('last-train')).keys()).map((r) => r.url);
    return performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\?v=|\/assets\//.test(n) && !kept.includes(n)).length;
  }), { timeout: 30_000 }).toBe(0);

  await context.setOffline(true);
  await page.goto('about:blank');
  await page.goto('');
  await press(page, 'menu.continue');
  await expect(page.getByText(t('ready.click'))).toBeVisible({ timeout: 60_000 });
  await page.goto('#/');
  await press(page, 'menu.settings');
  await expect(page.getByRole('heading', { name: t('settings.title') })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the trailer plays through the service worker without filling its cache', async ({ page }) => {
  const errors = await open(page);
  test.skip(!(await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.64001f, mp4a.40.2"') !== '')), 'This browser cannot show the film');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await press(page, 'menu.trailer');
  await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0.5);
  // Jumping ahead needs parts of the file.
  await page.evaluate(() => void (document.querySelector('video')!.currentTime = 57.3));
  await expect(page.getByRole('button', { name: t('menu.start'), exact: true })).toBeVisible();
  expect(await page.evaluate(async () => (await (await caches.open('last-train')).keys()).filter((r) => r.url.includes('video/')).length)).toBe(0);
  expect(errors).toEqual([]);
});

test('old files leave the cache when a new version starts', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const cache = await caches.open('last-train');
    await cache.put('models/bed.glb?v=0000000000', new Response('old'));
    await (await navigator.serviceWorker.getRegistration())!.unregister();
  });
  await page.reload();
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('last-train')).keys()).filter((r) => r.url.includes('v=0000000000')).length)).toBe(0);
});

test('an account carries saves from one device to another, and can be deleted', async ({ browser }) => {
  const email = `player${Date.now()}@example.com`;
  const password = 'correct horse battery';
  const sign = async (page: Page, key: MessageKey): Promise<void> => {
    await page.getByLabel(t('account.email')).fill(email);
    await page.getByLabel(t('account.password')).fill(password);
    await press(page, key);
  };
  const phone = await (await browser.newContext()).newPage();
  const errors = await open(phone);
  await press(phone, 'menu.start');
  await expect(phone.getByText(t('ready.click'))).toBeVisible({ timeout: 60_000 });
  await phone.goto('#/account');
  await press(phone, 'account.toRegister');
  await sign(phone, 'account.register');
  await expect(phone.getByText(t('account.sync.idle'))).toBeVisible();

  const desktop = await (await browser.newContext()).newPage();
  errors.push(...(await open(desktop)));
  await expect(desktop.getByRole('button', { name: t('menu.continue') })).toHaveCount(0);
  await press(desktop, 'menu.account');
  await desktop.getByLabel(t('account.email')).fill(email);
  await desktop.getByLabel(t('account.password')).fill('not the password');
  await press(desktop, 'account.login');
  await expect(desktop.getByRole('alert')).toHaveText(t('account.error.credentials'));
  await sign(desktop, 'account.login');
  await expect(desktop.getByText(t('account.sync.idle'))).toBeVisible();
  await press(desktop, 'common.back');
  await expect(desktop.getByRole('button', { name: t('menu.continue') })).toBeVisible();

  await press(desktop, 'menu.account');
  await press(desktop, 'account.delete');
  await desktop.getByLabel(t('account.password')).fill(password);
  await press(desktop, 'account.delete.confirm');
  await expect(desktop.getByLabel(t('account.email'))).toBeVisible();
  // The saves on the device itself are still there.
  await press(desktop, 'common.back');
  await expect(desktop.getByRole('button', { name: t('menu.continue') })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [shape, options] of Object.entries(SHAPES)) test.describe(shape, () => {
  const { defaultBrowserType: _, ...context } = options as typeof options & { defaultBrowserType?: string };
  test.use(context);
  test('the account page fits in every language', async ({ page }) => {
    const touch = shape !== 'desktop';
    const say = async (locale: Locale): Promise<(key: MessageKey) => string> => {
      await page.evaluate((l) => localStorage.setItem('last-train.settings.v1', JSON.stringify({ locale: l, quality: 'low' })), locale);
      await page.reload();
      return (key) => MESSAGES[locale][key];
    };
    await page.goto('#/account');
    for (const locale of ['th', 'ja', 'en'] as const) {
      const word = await say(locale);
      await page.getByRole('button', { name: word('account.toRegister'), exact: true }).click();
      await page.getByLabel(word('account.email')).fill(`${shape}${Date.now()}@example.com`);
      await page.getByLabel(word('account.password')).fill('correct horse battery');
      if (locale === 'en') continue;
      await page.route('**/auth/register', (route) => route.abort());
      await page.getByRole('button', { name: word('account.register'), exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText(word('account.error.offline'));
      await check(page, `${shape}-${locale}-account-form`, touch);
      await page.unroute('**/auth/register');
    }
    await page.getByRole('button', { name: t('account.register'), exact: true }).click();
    await expect(page.getByText(t('account.sync.idle'))).toBeVisible();
    for (const locale of ['en', 'th', 'ja'] as const) {
      const word = await say(locale);
      await expect(page.getByText(word('account.sync.idle'))).toBeVisible();
      await page.getByRole('button', { name: word('account.delete'), exact: true }).click();
      await check(page, `${shape}-${locale}-account`, touch);
    }
  });
});
