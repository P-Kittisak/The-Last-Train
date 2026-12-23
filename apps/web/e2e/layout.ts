import { devices, expect, type Page } from '@playwright/test';

export const SHAPES = {
  desktop: { viewport: { width: 1280, height: 720 } },
  landscape: { ...devices['Pixel 7 landscape'], viewport: { width: 780, height: 360 } },
  portrait: { ...devices['Pixel 7'], viewport: { width: 390, height: 780 } },
} as const;
/** Set E2E_SHOTS to a folder to look at every screen. */
const SHOTS = process.env.E2E_SHOTS;

/** Nothing may stick out at the sides, be cut off, or be too small for a thumb. */
export async function check(page: Page, name: string, touch: boolean): Promise<void> {
  await page.waitForTimeout(450);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.jpg`, quality: 80, type: 'jpeg' });
  const problems = await page.evaluate((thumbs) => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) found.push(`page is ${document.documentElement.scrollWidth}px wide`);
    for (const el of document.querySelectorAll<HTMLElement>('#app :is(p, h1, h2, h3, button, li, label, span, dd, dt, output, input)')) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (box.width < 2 || box.height < 2 || style.visibility === 'hidden' || !el.checkVisibility({ checkOpacity: true })) continue;
      const label = `${el.tagName} "${(el.getAttribute('aria-label') ?? el.innerText ?? '').trim().slice(0, 40)}"`;
      if (box.left < -1 || box.right > innerWidth + 1) found.push(`${label} sticks out: ${Math.round(box.left)}..${Math.round(box.right)}`);
      if (el.scrollWidth > el.clientWidth + 1 && style.overflowX === 'hidden' && style.textOverflow !== 'ellipsis' && el.clientWidth > 1) found.push(`${label} is cut off`);
      if (thumbs && el.matches('button:not(:disabled):not([aria-hidden])') && (box.height < 36 || box.width < 36)) found.push(`${label} is only ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
    return found;
  }, touch);
  expect.soft(problems, name).toEqual([]);
}
