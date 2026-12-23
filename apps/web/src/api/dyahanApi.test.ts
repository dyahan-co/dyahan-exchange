import { afterEach, describe, expect, it, vi } from 'vitest';
import { dyahanApi } from './dyahanApi';

describe('dyahanApi', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends registration and login JSON to the auth endpoints', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ userId: 'u1' }))
      .mockResolvedValueOnce(Response.json({ userId: 'u1' }));
    vi.stubGlobal('fetch', fetchMock);

    await dyahanApi.register('neo', 'secret');
    await dyahanApi.login('neo', 'secret');

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/auth/register', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'neo', password: 'secret', noticeAccepted: true }),
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/auth/login', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'neo', password: 'secret' }),
    });
  });

  it('sends bearer tokens for current user and logout, accepting an empty 204 response', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ userId: 'u1' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await dyahanApi.me('token');
    await expect(dyahanApi.logout('token')).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/auth/me', {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: 'Bearer token' },
      body: undefined,
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/auth/logout', {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: 'Bearer token' },
      body: undefined,
    });
  });

  it('encodes guess round IDs and submits the answer', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ status: 'WON' }));
    vi.stubGlobal('fetch', fetchMock);

    await dyahanApi.submitGuessAnswer('token', 'round/1', 'слон');

    expect(fetchMock).toHaveBeenCalledWith('/api/v1/guess-rounds/round%2F1/answers', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ answer: 'слон' }),
    });
  });

  it('normalizes network failures and API error responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')));
    await expect(dyahanApi.login('neo', 'secret')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      code: 'NETWORK_ERROR',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        Response.json(
          {
            message: ['first', 'second'],
            code: 'INVALID',
          },
          { status: 400 },
        ),
      ),
    );
    await expect(dyahanApi.login('neo', 'secret')).rejects.toMatchObject({
      name: 'ApiError',
      message: 'first, second',
      status: 400,
      code: 'INVALID',
    });
  });

  it('falls back to response text and a generic message for malformed errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(new Response('plain error', { status: 502 })),
    );
    await expect(dyahanApi.login('neo', 'secret')).rejects.toMatchObject({
      name: 'ApiError',
      message: 'Ошибка запроса (502)',
      status: 502,
    });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('', { status: 500 })));
    await expect(dyahanApi.login('neo', 'secret')).rejects.toMatchObject({
      message: 'Ошибка запроса (500)',
      status: 500,
    });
  });

  it('calls all bank, guess and duel endpoints with the expected paths and payloads', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(Response.json({ ok: true })));
    vi.stubGlobal('fetch', fetchMock);

    await dyahanApi.bankBoard(10);
    await dyahanApi.activeLoan('token');
    await dyahanApi.issueLoan('token', 'key');
    await dyahanApi.resetDemoLoan('token', 'loan/1');
    await dyahanApi.repayLoan('token', 'loan/1');
    await dyahanApi.startGuessRound('token');
    await dyahanApi.activeSlopDuel('token');
    await dyahanApi.openSlopDuels('token');
    await dyahanApi.joinSlopDuelQueue('token');
    await dyahanApi.cancelSlopDuelQueue('token');
    await dyahanApi.slopDuel('token', 'duel/1');
    await dyahanApi.submitSlopDuelAnswer('token', 'duel/1', 'кот');
    await dyahanApi.voteSlopDuel('token', 'duel/1', 'A');
    await expect(dyahanApi.activeSlopDuel('token')).resolves.toEqual({ ok: true });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/bank/loans/board?offset=10',
      '/api/v1/bank/loans/active',
      '/api/v1/bank/loans',
      '/api/v1/bank/loans/loan%2F1/demo-reset',
      '/api/v1/bank/loans/loan%2F1/repay',
      '/api/v1/guess-rounds',
      '/api/v1/duels/active',
      '/api/v1/duels/open',
      '/api/v1/duels/queue',
      '/api/v1/duels/queue/cancel',
      '/api/v1/duels/duel%2F1',
      '/api/v1/duels/duel%2F1/answers',
      '/api/v1/duels/duel%2F1/votes',
      '/api/v1/duels/active',
    ]);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/duels/duel%2F1/votes', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ side: 'A' }),
    });
  });

  it('returns null for an empty active duel response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(dyahanApi.activeSlopDuel('token')).resolves.toBeNull();
  });

  it('uploads a guess question as multipart form data with bearer authorization', async () => {
    const added = {
      id: 'q-1',
      imageObjectKey: 'q-1.png',
      imageUrl: 'http://localhost:9000/guess-images/q-1.png',
      answerNormalized: 'кот',
      hint: 'животное',
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json(added));
    vi.stubGlobal('fetch', fetchMock);
    const image = new File(['pixels'], 'cat.png', { type: 'image/png' });

    await expect(
      dyahanApi.uploadGuessQuestion('token', { image, answer: 'кот', hint: 'животное' }),
    ).resolves.toEqual(added);

    expect(fetchMock).toHaveBeenCalledWith('/api/v1/admin/guess-questions', {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: 'Bearer token' },
      body: expect.any(FormData),
    });
    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect(form.get('answer')).toBe('кот');
    expect(form.get('hint')).toBe('животное');
    expect(form.get('image')).toBe(image);
  });

  it('normalizes upload network and API errors', async () => {
    const image = new File(['pixels'], 'cat.png', { type: 'image/png' });
    const connectionLost = vi.fn();
    window.addEventListener('dyahan:connection-lost', connectionLost);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')));
    await expect(
      dyahanApi.uploadGuessQuestion('token', { image, answer: 'кот', hint: 'животное' }),
    ).rejects.toMatchObject({ name: 'ApiError', status: 0, code: 'NETWORK_ERROR' });

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ message: ['bad image', 'too large'] }, { status: 400 }),
        ),
    );
    await expect(
      dyahanApi.uploadGuessQuestion('token', { image, answer: 'кот', hint: 'животное' }),
    ).rejects.toMatchObject({ status: 400, message: 'bad image, too large' });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(new Response('bad gateway', { status: 502 })),
    );
    await expect(
      dyahanApi.uploadGuessQuestion('token', { image, answer: 'кот', hint: 'животное' }),
    ).rejects.toMatchObject({ status: 502, message: 'Ошибка запроса (502)' });

    expect(connectionLost).toHaveBeenCalledTimes(2);
    window.removeEventListener('dyahan:connection-lost', connectionLost);
  });
});
