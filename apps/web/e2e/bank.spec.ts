import { expect, test } from '@playwright/test';

test('shameboard is a public top-level section', async ({ page }) => {
  await page.route('**/api/v1/bank/loans/board**', (route) =>
    route.fulfill({ json: [{ nickname: 'LatePlayer', dueAt: new Date().toISOString() }] }),
  );

  await page.goto('/');
  await page.getByRole('link', { name: 'Доска позора' }).click();

  await expect(page).toHaveURL(/\/shameboard$/);
  await expect(page.getByRole('heading', { name: 'Доска позора' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'LatePlayer' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Доска позора' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await page.goto('/bank/board');
  await expect(page).toHaveURL(/\/shameboard$/);
});

test('bank issues and repays a loan through the API and restores it after reload', async ({
  page,
}) => {
  let balance = 0;
  let loan: { id: string; amount: number; status: string; dueAt: string } | null = null;
  let issueKey = '';
  await page.addInitScript(() => {
    localStorage.setItem('dyahan.sessionToken', 'test-token');
    localStorage.setItem(
      'dyahan.sessionUser',
      JSON.stringify({
        userId: 'u1',
        nickname: 'BankTester',
        role: 'PLAYER',
        status: 'ACTIVE',
      }),
    );
  });
  await page.route('https://mc.yandex.ru/**', (route) =>
    route.fulfill({ body: '', contentType: 'application/javascript' }),
  );
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) {
      await route.fulfill({
        json: { userId: 'u1', nickname: 'BankTester', role: 'PLAYER', status: 'ACTIVE' },
      });
    } else if (path.endsWith('/wallet')) {
      await route.fulfill({
        json: {
          currency: 'KUM',
          balanceMinor: String(balance),
          availableMinor: String(balance),
          heldMinor: '0',
          p2pBlockedUntil: null,
        },
      });
    } else if (path.endsWith('/loans/active')) {
      await route.fulfill({ json: loan });
    } else if (path.endsWith('/loans') && route.request().method() === 'POST') {
      issueKey = route.request().headers()['idempotency-key'] ?? '';
      balance = 10;
      loan = {
        id: 'loan-1',
        amount: 10,
        status: 'ACTIVE',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      };
      await route.fulfill({ json: loan });
    } else if (path.endsWith('/loan-1/repay') && loan) {
      balance = 0;
      const repaid = { ...loan, status: 'REPAID' };
      loan = null;
      await route.fulfill({ json: repaid });
    } else {
      await route.fulfill({ json: null });
    }
  });
  await page.goto('/bank');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Взять 10 КУМ' }).click();
  await expect(page).toHaveURL(/\/bank\/active$/);
  expect(issueKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Погасить кредит' })).toBeVisible();
  await page.getByRole('button', { name: 'Погасить кредит' }).click();
  await expect(page).toHaveURL(/\/bank$/);
  await expect(page.getByRole('button', { name: 'Взять 10 КУМ' })).toBeVisible();
  expect(balance).toBe(0);
});
