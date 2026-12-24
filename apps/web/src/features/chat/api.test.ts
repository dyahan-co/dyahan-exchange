import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { session } from '../../auth/session';
import { chatApi } from './api';

vi.mock('../../auth/session', () => ({
  session: { getToken: vi.fn() },
}));

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(session.getToken).mockReturnValue('test-session');
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it('requires authentication before making a request', async () => {
  vi.mocked(session.getToken).mockReturnValue(null);

  await expect(chatApi.list()).rejects.toThrow('Войдите в аккаунт');

  expect(fetchMock).not.toHaveBeenCalled();
});

it('loads threads with authorization and without caching', async () => {
  fetchMock.mockResolvedValue(json([]));

  await expect(chatApi.list()).resolves.toEqual([]);

  expect(fetchMock).toHaveBeenCalledWith(
    '/api/v1/chat/threads',
    expect.objectContaining({
      method: 'GET',
      headers: { Authorization: 'Bearer test-session' },
      cache: 'no-store',
    }),
  );
});

it('opens a conversation by nickname', async () => {
  fetchMock.mockResolvedValue(json({ id: 'thread-1' }));

  await chatApi.open({ nickname: 'Bob' });

  expect(fetchMock).toHaveBeenCalledWith(
    '/api/v1/chat/threads',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ nickname: 'Bob' }),
    }),
  );
});

it('passes both history cursor types', async () => {
  fetchMock.mockImplementation(async () => json({ messages: [], hasMore: false }));

  await chatApi.history('thread-1', { before: '50' });
  await chatApi.history('thread-1', { after: '100' });

  expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/chat/threads/thread-1/messages?before=50');

  expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/chat/threads/thread-1/messages?after=100');
});

it('sends a text message with an idempotency key', async () => {
  fetchMock.mockResolvedValue(json({ id: '1' }));

  await chatApi.send('thread-1', 'Привет', 'client-1');

  expect(fetchMock).toHaveBeenCalledWith(
    '/api/v1/chat/threads/thread-1/messages',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        body: 'Привет',
        clientId: 'client-1',
      }),
    }),
  );
});

it('uploads a photo and loads it through an authenticated endpoint', async () => {
  fetchMock
    .mockResolvedValueOnce(json({ id: '42' }))
    .mockResolvedValueOnce(json({ contentType: 'image/png', base64: 'aW1hZ2U=' }));

  await chatApi.sendPhoto('thread-1', 'aW1hZ2U=', 'client-1');

  const photo = await chatApi.photo('thread-1', '42');

  expect(photo.contentType).toBe('image/png');

  expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/chat/threads/thread-1/photos');

  expect(fetchMock.mock.calls[0][1]?.body).toBe(
    JSON.stringify({
      base64: 'aW1hZ2U=',
      clientId: 'client-1',
    }),
  );

  expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/chat/threads/thread-1/messages/42/photo');

  expect(fetchMock.mock.calls[1][1]?.headers).toEqual({
    Authorization: 'Bearer test-session',
  });
});

it.each([
  [400, 'Проверьте никнейм или текст сообщения'],
  [401, 'Сессия истекла'],
  [404, 'Диалог или собеседник не найден'],
  [409, 'Ключ отправки уже использован'],
  [413, 'Фотография слишком большая'],
  [500, 'Чат временно недоступен'],
])('handles HTTP %s', async (status, message) => {
  fetchMock.mockResolvedValue(json({}, status));

  await expect(chatApi.list()).rejects.toThrow(message);
});
