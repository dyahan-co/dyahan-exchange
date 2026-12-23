import { ServiceUnavailableException } from '@nestjs/common';
import { CoreApiService } from './core-api.service';

describe('CoreApiService', () => {
  const service = new CoreApiService();
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('forwards JSON requests with bearer authorization', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce({
      status: 200,
      text: async () => JSON.stringify({ duelId: 'duel-1' }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(service.forward('/api/v1/duels/active', 'GET', 'Bearer token')).resolves.toEqual({
      status: 200,
      body: { duelId: 'duel-1' },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      new URL('/api/v1/duels/active', 'http://localhost:8080'),
      {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: 'Bearer token' },
        body: undefined,
      },
    );
  });

  it('serializes JSON bodies and handles empty or plain-text responses', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ status: 204, text: async () => '' })
      .mockResolvedValueOnce({ status: 400, text: async () => 'plain error' });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      service.forward('/api/v1/duels/duel%2F1/votes', 'POST', undefined, { side: 'A' }),
    ).resolves.toEqual({ status: 204, body: null });
    expect(fetchMock).toHaveBeenCalledWith(
      new URL('/api/v1/duels/duel%2F1/votes', 'http://localhost:8080'),
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ side: 'A' }),
      },
    );

    await expect(service.forward('/api/v1/health', 'GET')).resolves.toEqual({
      status: 400,
      body: 'plain error',
    });
  });

  it('turns network failures into 503 CORE_UNAVAILABLE', async () => {
    global.fetch = jest.fn().mockRejectedValueOnce(new Error('offline')) as unknown as typeof fetch;

    await expect(service.forward('/api/v1/wallet', 'GET')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
