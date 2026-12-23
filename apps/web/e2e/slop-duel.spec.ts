import { expect, test, type Page, type Route } from '@playwright/test';

type Duel = {
  duelId: string;
  status: 'WAITING' | 'ANSWERING' | 'VOTING' | 'SETTLED' | 'CANCELLED';
  yourSide: 'A' | 'B' | null;
  imageUrl: string;
  playerANickname: string;
  playerBNickname: string | null;
  answerA: string | null;
  answerB: string | null;
  votesA: number;
  votesB: number;
  yourVote: 'A' | 'B' | null;
  deadline: string | null;
  winnerSide: 'A' | 'B' | 'DRAW' | null;
  createdAt: string;
  settledAt: string | null;
};

function makeDuel(overrides: Partial<Duel> = {}): Duel {
  return {
    duelId: '00000000-0000-4000-8000-000000000001',
    status: 'WAITING',
    yourSide: 'A',
    imageUrl: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E',
    playerANickname: 'DuelPlayerA',
    playerBNickname: 'DuelPlayerB',
    answerA: null,
    answerB: null,
    votesA: 0,
    votesB: 0,
    yourVote: null,
    deadline: new Date(Date.now() + 60_000).toISOString(),
    winnerSide: null,
    createdAt: new Date().toISOString(),
    settledAt: null,
    ...overrides,
  };
}

async function signIn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('dyahan.sessionToken', 'duel-e2e-token');
    localStorage.setItem(
      'dyahan.sessionUser',
      JSON.stringify({
        userId: 'duel-e2e-user',
        nickname: 'DuelTester',
        role: 'PLAYER',
        status: 'ACTIVE',
      }),
    );
  });
}

async function fulfillJson(route: Route, body: unknown) {
  await route.fulfill({ json: body });
}

test('market game card opens the guest slop-duel sign-in screen', async ({ page }) => {
  await page.route('https://mc.yandex.ru/**', (route) => route.abort());
  await page.goto('/');

  await page.getByRole('link', { name: /Найти соперника/ }).click();

  await expect(page).toHaveURL(/\/slop-duel$/);
  await expect(page.getByRole('heading', { name: 'Войдите, чтобы играть' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Войти', exact: true })).toHaveAttribute(
    'href',
    '/login',
  );
});

test('player can join and cancel the queue without losing the page state', async ({ page }) => {
  await signIn(page);
  let duel: Duel | null = null;

  await page.route('**/api/v1/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();

    if (pathname.endsWith('/wallet')) return fulfillJson(route, { availableMinor: '28' });
    if (pathname.endsWith('/duels/active')) {
      return fulfillJson(
        route,
        duel?.status === 'CANCELLED' || duel?.status === 'SETTLED' ? null : duel,
      );
    }
    if (pathname.endsWith('/duels/open')) return fulfillJson(route, []);
    if (pathname.endsWith('/duels/queue/cancel') && method === 'POST') {
      duel = makeDuel({ status: 'CANCELLED' });
      return fulfillJson(route, duel);
    }
    if (pathname.endsWith('/duels/queue') && method === 'POST') {
      duel = makeDuel();
      return fulfillJson(route, duel);
    }
    if (pathname.endsWith(`/${duel?.duelId}`) && method === 'GET') return fulfillJson(route, duel);
    return fulfillJson(route, null);
  });

  await page.goto('/slop-duel');
  await page.getByRole('button', { name: 'Найти соперника' }).click();
  await expect(page.getByRole('heading', { name: 'Взнос 5 КУМ зарезервирован' })).toBeVisible();

  await page.getByRole('button', { name: 'Отменить поиск' }).click();
  await expect(page.getByRole('heading', { name: 'Соперник не найден' })).toBeVisible();
  await expect(page.getByText('Поиск завершён, взнос возвращён.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Попробовать ещё раз' })).toBeEnabled();
});

test('player submits a prompt and cannot vote in their own duel', async ({ page }) => {
  await signIn(page);
  let duel = makeDuel({
    status: 'ANSWERING',
    yourSide: 'A',
    answerA: null,
    answerB: null,
  });

  await page.route('**/api/v1/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();

    if (pathname.endsWith('/wallet')) return fulfillJson(route, { availableMinor: '28' });
    if (pathname.endsWith('/duels/active')) return fulfillJson(route, duel);
    if (pathname.endsWith('/duels/open')) return fulfillJson(route, []);
    if (pathname.endsWith('/answers') && method === 'POST') {
      duel = makeDuel({
        status: 'VOTING',
        yourSide: 'A',
        answerA: 'Кот покупает весь рынок',
        answerB: 'Ликвидность ушла за кофе',
      });
      return fulfillJson(route, duel);
    }
    if (pathname.endsWith(`/${duel.duelId}`) && method === 'GET') return fulfillJson(route, duel);
    return fulfillJson(route, null);
  });

  await page.goto('/slop-duel');
  await expect(page.getByRole('heading', { name: 'Ваш промпт' })).toBeVisible();
  await page.getByLabel('Придумайте промпт').fill('Кот покупает весь рынок');
  await page.getByRole('button', { name: 'Зафиксировать промпт' }).click();

  await expect(page.getByRole('heading', { name: 'Выберите лучший промпт' })).toBeVisible();
  await expect(page.getByText('Кот покупает весь рынок')).toBeVisible();
  await expect(page.getByRole('button', { name: /Голос за A/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Голос за B/ })).toBeDisabled();
});

test('spectator votes, reloads the duel and sees the settled result', async ({ page }) => {
  await signIn(page);
  let duel = makeDuel({
    status: 'VOTING',
    yourSide: null,
    answerA: 'Кот покупает весь рынок',
    answerB: 'Ликвидность ушла за кофе',
  });

  await page.route('**/api/v1/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();

    if (pathname.endsWith('/wallet')) return fulfillJson(route, { availableMinor: '28' });
    if (pathname.endsWith('/duels/active')) {
      return fulfillJson(route, duel.status === 'SETTLED' ? null : duel);
    }
    if (pathname.endsWith('/duels/open')) return fulfillJson(route, []);
    if (pathname.endsWith('/votes') && method === 'POST') {
      duel = { ...duel, yourVote: 'A', votesA: 2 };
      return fulfillJson(route, duel);
    }
    if (pathname.endsWith(`/${duel.duelId}`) && method === 'GET') return fulfillJson(route, duel);
    return fulfillJson(route, null);
  });

  await page.goto('/slop-duel');
  await page.getByRole('button', { name: 'Голос за A · ставка 1 КУМ' }).click();
  await expect(
    page.getByText('Голос принят. Ставка 1 КУМ зарезервирована до результата.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ваш голос' })).toBeDisabled();

  duel = { ...duel, status: 'SETTLED', winnerSide: 'A', settledAt: new Date().toISOString() };
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Ваш голос за победителя' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Иллюстрация победы в дуэли' })).toBeVisible();
});

test('upload form saves a question and offers a route back to the duel', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/v1/admin/guess-questions') {
      return fulfillJson(route, {
        id: 'question-e2e-1',
        imageObjectKey: 'question-e2e-1.png',
        imageUrl: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E',
        answerNormalized: 'кот',
        hint: 'Домашнее животное',
      });
    }
    if (pathname === '/api/v1/wallet') return fulfillJson(route, { availableMinor: '28' });
    return fulfillJson(route, null);
  });

  await page.goto('/add-image');
  await page.locator('input[name="image"]').setInputFiles({
    name: 'duel.png',
    mimeType: 'image/png',
    buffer: Buffer.from('image bytes'),
  });
  await page.getByLabel('Ответ').fill('кот');
  await page.getByLabel('Подсказка').fill('Домашнее животное');
  await page.getByRole('button', { name: 'Загрузить' }).click();

  await expect(page.getByText('ЗАГРУЖЕНО')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Загруженное изображение' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'К дуэлям' })).toHaveAttribute('href', '/slop-duel');
});
