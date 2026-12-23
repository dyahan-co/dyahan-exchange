import { expect, test } from '@playwright/test';

test('profile navigation opens the public shameboard and returns to the profile', async ({
  page,
}) => {
  await page.route('https://mc.yandex.ru/**', (route) =>
    route.fulfill({ body: '', contentType: 'application/javascript' }),
  );
  await page.addInitScript(() => {
    localStorage.setItem('dyahan.sessionToken', 'profile-test-token');
    localStorage.setItem(
      'dyahan.sessionUser',
      JSON.stringify({
        userId: 'profile-user',
        nickname: 'ProfileTester',
        role: 'PLAYER',
        status: 'ACTIVE',
      }),
    );
  });
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) {
      await route.fulfill({
        json: {
          userId: 'profile-user',
          nickname: 'ProfileTester',
          role: 'PLAYER',
          status: 'ACTIVE',
        },
      });
    } else if (path.endsWith('/wallet')) {
      await route.fulfill({
        json: {
          currency: 'KUM',
          balanceMinor: '28',
          availableMinor: '28',
          heldMinor: '4',
          p2pBlockedUntil: null,
          availableDrMinor: '1200',
        },
      });
    } else if (path.endsWith('/wallet/history')) {
      await route.fulfill({ json: [] });
    } else if (path.endsWith('/bank/loans/active')) {
      await route.fulfill({ json: null });
    } else if (path.endsWith('/bank/loans/board')) {
      await route.fulfill({
        json: [{ nickname: 'LatePlayer', dueAt: new Date().toISOString() }],
      });
    } else {
      await route.fulfill({ json: null });
    }
  });

  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'ProfileTester' })).toBeVisible();
  await expect(page.getByText('Нет долга')).toBeVisible();

  await page.getByRole('link', { name: 'Доска позора' }).click();
  await expect(page).toHaveURL(/\/shameboard$/);
  await expect(page.getByRole('heading', { name: 'LatePlayer' })).toBeVisible();

  await page.getByRole('link', { name: /ProfileTester/ }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole('heading', { name: 'ProfileTester' })).toBeVisible();
});
