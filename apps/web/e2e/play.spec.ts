import { devices, expect, test } from '@playwright/test';
import { Bot } from './bot';

test('saving by hand, loading and deleting', async ({ page }) => {
  const bot = await Bot.open(page);
  await bot.startAt('ch2');
  await bot.standAt('dining', 0, 3);
  await page.keyboard.press('KeyP');
  await bot.phase('paused');
  await bot.button('pause.save').click();
  await bot.button('saves.save').nth(1).click();
  await expect(page.getByText(bot.t('notice.saved'))).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: bot.t('chapter.ch2.name') })).toBeVisible();
  // Another save on the same slot asks first.
  await bot.button('saves.save').nth(1).click();
  await expect(bot.button('saves.overwrite')).toBeVisible();
  await page.keyboard.press('Escape');
  await bot.button('pause.quit').click();

  // A new visit, days later.
  await page.reload();
  await bot.phase('title');
  await bot.button('menu.saves').click();
  await page.getByRole('listitem').filter({ hasText: `${bot.t('saves.slot')} 2` }).getByRole('button', { name: bot.t('saves.load') }).click();
  await bot.board();
  const place = await bot.stage((s) => s.story.state.place);
  expect(place).toMatchObject({ car: 'dining' });
  expect(place.z).toBeCloseTo(3, 0);

  await page.goto('#/saves');
  const slot = page.getByRole('listitem').filter({ hasText: `${bot.t('saves.slot')} 2` });
  await slot.getByRole('button', { name: bot.t('saves.delete') }).click();
  await slot.getByRole('button', { name: bot.t('saves.delete') }).click();
  await expect(slot).toContainText(bot.t('saves.empty'));
  bot.healthy();
});

test('continuing after closing the tab', async ({ page }) => {
  const bot = await Bot.open(page);
  await bot.newGame();
  await bot.use('a.phone');
  await bot.standAt('passengerA', 0, -4);
  await page.waitForTimeout(200);
  await page.reload();
  await page.goto('./#/');
  await page.reload();
  await bot.button('menu.continue').click();
  await bot.board();
  expect(await bot.has('phoneRead')).toBe(true);
  expect((await bot.stage((s) => s.story.state.place)).z).toBeCloseTo(-4, 0);
  bot.healthy();
});

test('the charm calms, once per charge, and other things say why not', async ({ page }) => {
  const bot = await Bot.open(page);
  await bot.newGame();
  await bot.stage((s) => { s.story.give('omamori'); s.story.state.omamori = 2; s.story.give('comb'); s.story.calm(-60); });
  await page.keyboard.press('Tab');
  await bot.phase('modal');
  await bot.button('item.omamori').click();
  await bot.button('inventory.use').click();
  const sanity = await bot.stage((s) => s.story.state.sanity);
  expect(sanity).toBeGreaterThan(41);
  expect(await bot.stage((s) => s.story.state.omamori)).toBe(1);
  await page.keyboard.press('Digit2');
  await bot.button('inventory.use').click();
  await expect(page.getByText(bot.t('notice.inventory.cannotUse'))).toBeVisible();
  await page.keyboard.press('Tab');
  await bot.phase('playing');
  bot.healthy();
});

test('settings take effect at once and are kept', async ({ page }) => {
  const bot = await Bot.open(page);
  await page.goto('#/settings');
  await page.getByText('日本語', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('設定');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('設定');
  bot.healthy();
});

test('a hidden player is not found, one in the open is caught', async ({ page }) => {
  const bot = await Bot.open(page, { haunted: true });
  await bot.startAt('ch3');
  await bot.stage((s) => { s.director.update = () => {}; s.story.set('ledgerRead'); s.threats.arrange(); });
  await bot.stage((s) => { s.threats.ghosts.conductor.moveTo({ x: 0, z: s.worldPlace('storage', 0, 0).z }); });
  // Into the locker, before he looks round.
  await bot.stage((s) => { s.threats.update = ((real) => { s.realUpdate = real; return () => {}; })(s.threats.update); });
  await bot.stage((s) => { const at = s.worldPlace('storage', 1.12, 6.55, 1); s.player.teleport(s.worldPlace('storage', 0.2, 6.55)); s.player.yaw = -Math.PI / 2; s.player.pitch = 0; return at; });
  await expect(page.getByText(bot.t('prompt.hide'))).toBeVisible();
  await bot.interact();
  await expect(page.getByText(bot.t('prompt.leaveHiding'))).toBeVisible();
  await bot.stage((s) => { s.threats.update = s.realUpdate; });
  await page.waitForTimeout(6000);
  expect(await bot.stage((s) => s.story.state.timesCaught)).toBe(0);

  await page.keyboard.press('KeyE');
  // Face to face. With his back turned he would not notice somebody who stands still in the dark.
  await bot.stage((s) => { const him = s.threats.ghosts.conductor; him.moveTo({ x: 0, z: s.worldPlace('storage', 0, 2).z }); him.wait(); him.yaw = 0; s.player.teleport(s.worldPlace('storage', 0, 5.5), 0); });
  await page.waitForFunction(() => (window as any).__game.stage.story.state.timesCaught === 1, undefined, { timeout: 25_000 });
  await expect(page.getByText(bot.t('notice.caught'))).toBeVisible();
  expect(await bot.stage((s) => s.story.state.sanity)).toBeLessThan(70);
  bot.healthy();
});

test('every surprise shows its face and then lets go', async ({ page }) => {
  const bot = await Bot.open(page, { quality: 'high' });
  await bot.startAt('ch1');
  for (const scare of ['inFace', 'rush', 'hanging', 'windowSlam', 'approach', 'ceiling', 'decoy', 'behind']) {
    await bot.standAt('passengerB', 0, 2);
    // One at a time: what may follow is chance.
    await bot.stage((s) => { s.scares.pending = s.scares.waiting = null; });
    await bot.stage((s, id) => s.horrors.play(id), scare);
    if (scare === 'behind') {
      // She stands where nobody is looking.
      await page.waitForTimeout(400);
      await bot.stage((s) => { s.player.yaw += Math.PI; });
    }
    await page.waitForFunction(() => { const s = (window as any).__game.stage; return s.scares.busy || s.scares.s.cast.some((a: any) => a.root.visible); }, undefined, { timeout: 9000 });
    await page.waitForFunction(() => !(window as any).__game.stage.scares.busy, undefined, { timeout: 9000 });
  }
  bot.healthy();
});

test('a ghost that hunts makes the player look it in the face', async ({ page }) => {
  const bot = await Bot.open(page, { haunted: true });
  await bot.startAt('ch3');
  await bot.stage((s) => { s.director.update = () => {}; s.random = () => 0.5; s.threats.random = () => 0.5; s.story.set('ledgerRead'); s.threats.arrange(); });
  // He comes from behind.
  await bot.stage((s) => { const him = s.threats.ghosts.conductor; s.player.teleport(s.worldPlace('storage', 0, 3), 0); him.moveTo({ x: 0, z: s.worldPlace('storage', 0, 7).z }); him.yaw = Math.PI; him.wait(); });
  // He has to be drawn at his new place before anybody can look at him there.
  await page.waitForFunction(() => { const { threats } = (window as any).__game.stage; return Math.abs(threats.actor('conductor').root.position.z - threats.ghosts.conductor.position.z) < 0.2; });
  await bot.stage((s) => s.threats.ghosts.conductor.alert({ x: 0, z: s.player.feet.z }));
  await page.waitForFunction(() => (window as any).__game.stage.gaze.active);
  await page.waitForFunction(() => { const s = (window as any).__game.stage; return s.view.direction.z > 0.95; });
  // Then the player is free again, and has been given a moment.
  await page.waitForFunction(() => !(window as any).__game.stage.gripped);
  expect(await bot.stage((s) => s.story.state.timesCaught)).toBe(0);
  bot.healthy();
});

test('sometimes somebody waits behind a door', async ({ page }) => {
  const bot = await Bot.open(page);
  await bot.startAt('ch2');
  await bot.standAt('dining', 0, -7.8);
  await bot.stage((s) => { s.director.ambush = (_: unknown, id: string) => id === 'doorway'; });
  await expect(page.getByTestId('prompt')).toBeVisible();
  await bot.interact();
  await page.waitForFunction(() => (window as any).__game.stage.scares.s.cast.some((a: any) => a.root.visible));
  await page.waitForFunction(() => !(window as any).__game.stage.gripped);
  expect(await bot.stage((s) => s.door('dining.front').motion.shut)).toBe(false);
  bot.healthy();
});

test.describe('with thumbs', () => {
  const { defaultBrowserType: _, ...phone } = devices['Pixel 7 landscape'];
  test.use(phone);

  test('walking, looking and the buttons', async ({ page, browserName }) => {
    const bot = await Bot.open(page);
    await bot.newGame();
    const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]): Promise<void> => {
      if (cdp) return void (await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) }));
      // Only Chrome lets a test put two real fingers on the screen. Elsewhere the page is told that they are there.
      await page.evaluate(([name, list]) => {
        const held = ((window as any).__fingers ??= []) as { on: Element; x: number; y: number }[];
        Element.prototype.setPointerCapture = () => {};
        const tell = (kind: string, id: number): void => void held[id]!.on.dispatchEvent(new PointerEvent(kind, { pointerId: id + 2, pointerType: 'touch', isPrimary: id === 0, clientX: held[id]!.x, clientY: held[id]!.y, bubbles: true, cancelable: true }));
        if (name === 'touchEnd') held.splice(0).forEach((finger, id) => { held[id] = finger; tell('pointerup', id); });
        else list.forEach(([x, y], id) => { held[id] = { on: held[id]?.on ?? document.elementFromPoint(x, y)!, x, y }; tell(name === 'touchStart' ? 'pointerdown' : 'pointermove', id); });
      }, [type, points] as const);
    };
    const { width, height } = page.viewportSize()!;
    const stick: [number, number] = [width * 0.14, height * 0.75];
    const before = await bot.stage((s) => ({ z: s.player.feet.z, yaw: s.player.yaw }));
    // Both thumbs at once: one walks while the other looks.
    await touch('touchStart', stick, [width * 0.6, height * 0.4]);
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', [stick[0], stick[1] - i * 5], [width * 0.6 + i * 6, height * 0.4]);
      await page.waitForTimeout(60);
    }
    await touch('touchEnd');
    const after = await bot.stage((s) => ({ z: s.player.feet.z, yaw: s.player.yaw }));
    expect(Math.abs(after.z - before.z)).toBeGreaterThan(0.3);
    expect(Math.abs(after.yaw - before.yaw)).toBeGreaterThan(0.1);

    await bot.button('keys.flashlight').tap();
    await expect.poll(() => bot.stage((s) => s.player.state.flashlight)).toBe(true);
    await bot.button('keys.crouch').tap();
    await expect.poll(() => bot.stage((s) => s.player.state.crouching)).toBe(true);
    await bot.button('keys.inventory').tap();
    await bot.phase('modal');
    await bot.button('common.close').tap();
    await bot.phase('playing');
    await bot.button('keys.pause').tap();
    await bot.phase('paused');
    bot.healthy();
  });
});
