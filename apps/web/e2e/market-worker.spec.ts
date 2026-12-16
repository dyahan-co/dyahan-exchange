import { expect, test } from '@playwright/test';

test('market chart starts a worker and updates its range', async ({ page }) => {
  await page.route('https://mc.yandex.ru/**', (route) => route.abort());
  const workerPromise = page.waitForEvent('worker');
  await page.goto('/');
  const worker = await workerPromise;
  expect(worker.url()).toContain('marketSeries.worker');
  await page.getByRole('button', { name: '1 н' }).click();
  await expect(page.getByLabel('Демо-график КУМ за 1 н')).toBeVisible();
  const canvas = page.getByLabel('Демо-график КУМ за 1 н');
  await expect(canvas).toBeVisible();
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => {
        const context = element.getContext('2d');
        return (
          context
            ?.getImageData(0, 0, element.width, element.height)
            .data.some((value, index) => index % 4 === 3 && value > 0) ?? false
        );
      }),
    )
    .toBe(true);
  await canvas.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.chart-tooltip')).toBeVisible();
});
