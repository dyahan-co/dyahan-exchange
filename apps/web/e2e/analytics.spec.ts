import { expect, test } from '@playwright/test';

test('analytics follows registration and a real UI round without exposing user input', async ({
  page,
}) => {
  // Replace Metrika transport: automated runs never send visits to the real counter.
  await page.route('https://mc.yandex.ru/**', (route) =>
    route.fulfill({ body: '', contentType: 'application/javascript' }),
  );
  await page.addInitScript(() => {
    const calls: unknown[][] = [];
    Object.assign(window, { analyticsCalls: calls, ym: (...args: unknown[]) => calls.push(args) });
  });
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = path.endsWith('/auth/register')
      ? {
          userId: 'u1',
          nickname: 'AnalyticsTester',
          role: 'PLAYER',
          sessionToken: 'secret-token',
          sessionExpiresAt: '2099-01-01T00:00:00Z',
        }
      : path.endsWith('/auth/me')
        ? { userId: 'u1', nickname: 'AnalyticsTester', role: 'PLAYER', status: 'ACTIVE' }
        : path.endsWith('/wallet')
          ? {
              currency: 'KUM',
              balanceMinor: '1',
              availableMinor: '1',
              heldMinor: '0',
              p2pBlockedUntil: null,
            }
          : path.endsWith('/answers')
            ? {
                roundId: 'private-round',
                status: 'WON',
                score: 1,
                correct: true,
                rewardTransactionId: 'tx1',
                closedAt: new Date().toISOString(),
              }
            : {
                roundId: 'private-round',
                imageUrl:
                  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
                imageObjectKey: 'private-image',
                hint: 'test',
                expiresAt: new Date(Date.now() + 120000).toISOString(),
              };
    await route.fulfill({ json });
  });
  await page.goto('/register?answer=private-answer#secret-token');
  await page.getByPlaceholder('Придумайте ник').fill('AnalyticsTester');
  await page.getByPlaceholder('Придумайте пароль').fill('SecretPassword123');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await expect(page).toHaveURL(/\/intro$/);
  const registrationCalls = await page.evaluate(
    () => (window as unknown as { analyticsCalls: unknown[][] }).analyticsCalls,
  );
  expect(registrationCalls.filter((call) => call[2] === 'registration_completed')).toHaveLength(1);
  expect(JSON.stringify(registrationCalls)).not.toMatch(
    /private-answer|secret-token|AnalyticsTester|SecretPassword123/,
  );
  await page.goto('/guess');
  await page.getByRole('textbox', { name: 'Ваш ответ' }).fill('private-answer');
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ответ засчитан' })).toBeVisible();
  const calls = await page.evaluate(
    () => (window as unknown as { analyticsCalls: unknown[][] }).analyticsCalls,
  );
  // Full navigation reset the spy. Round start and result each happen exactly once.
  expect(calls.filter((call) => call[2] === 'guess_round_started')).toHaveLength(1);
  expect(calls.filter((call) => call[2] === 'guess_completed')).toEqual([
    [115148202, 'reachGoal', 'guess_completed', { outcome: 'won', source: 'server' }],
  ]);
  expect(JSON.stringify(calls)).not.toMatch(
    /private-answer|secret-token|AnalyticsTester|private-round|private-image/,
  );
});

test('loader preserves the first view while the tag is loading and tracks SPA navigation once', async ({
  page,
}) => {
  let releaseTag!: () => void;
  const tagReleased = new Promise<void>((resolve) => {
    releaseTag = resolve;
  });
  await page.route('https://mc.yandex.ru/**', async (route) => {
    await tagReleased;
    await route.fulfill({
      contentType: 'application/javascript',
      body: `
      const queued = window.ym.a || [];
      window.deliveredAnalytics = [];
      window.ym = (...args) => window.deliveredAnalytics.push(args);
      queued.forEach(args => window.ym(...args));
    `,
    });
  });
  // No preinstalled ym spy: exercise our real loader and its command queue.
  await page.goto('/?private=do-not-send#secret', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: /Рынок КУМcoin/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.ym?.a?.length)).toBe(2);
  releaseTag();
  const commands = () =>
    page.evaluate(
      () => (window as unknown as { deliveredAnalytics: unknown[][] }).deliveredAnalytics ?? [],
    );
  await expect.poll(async () => (await commands()).map((call) => call[1])).toEqual(['init', 'hit']);
  await page
    .getByRole('link', { name: /Создать аккаунт/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/register$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: /Рынок КУМcoin/ })).toBeVisible();
  await expect
    .poll(async () =>
      (await commands())
        .filter((call) => call[1] === 'hit')
        .map((call) => new URL(String(call[2])).pathname),
    )
    .toEqual(['/', '/register', '/']);
  const calls = await commands();
  expect(calls.filter((call) => call[1] === 'init')).toHaveLength(1);
  expect(JSON.stringify(calls)).not.toMatch(/do-not-send|secret/);
});
