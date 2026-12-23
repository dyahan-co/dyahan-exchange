import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '../../auth/session';
import { p2pApi } from './api';

vi.mock('../../auth/session', () => ({
  session: { getToken: vi.fn() },
}));

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const order = {
  orderId: 'order-1',
  ownerId: 'owner-1',
  ownerNickname: 'Игрок',
  comment: null,
  side: 'SELL_KUM',
  quantityKum: 5,
  priceDrub: 41,
  totalDrub: 205,
  status: 'OPEN',
  createdAt: '2026-12-22T00:00:00Z',
  expiresAt: '2026-12-23T00:00:00Z',
  closedAt: null,
};

beforeEach(() => {
  vi.mocked(session.getToken).mockReturnValue('session-token');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('P2P API', () => {
  it('loads public orders with side and active filters', async () => {
    fetchMock.mockResolvedValueOnce(json({ items: [order], page: 0, size: 20 }));

    await expect(
      p2pApi.listOrders({ side: 'SELL_KUM', minQuantityKum: 3, maxPriceDrub: 42 }),
    ).resolves.toMatchObject({ items: [order] });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/p2p/orders?side=SELL_KUM&page=0&size=20&minQuantityKum=3&maxPriceDrub=42',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer session-token' }),
      }),
    );
  });

  it('does not require authentication to browse orders', async () => {
    vi.mocked(session.getToken).mockReturnValue(null);
    fetchMock.mockResolvedValueOnce(json({ items: [] }));

    await p2pApi.listOrders({ side: 'BUY_KUM' });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/p2p/orders?side=BUY_KUM&page=0&size=20',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });

  it('creates an order with auth and an idempotency key', async () => {
    fetchMock.mockResolvedValueOnce(json(order, 201));

    await expect(
      p2pApi.createOrder(
        { side: 'SELL_KUM', quantityKum: 5, priceDrub: 41, comment: 'Только обмен в игре' },
        'create-key',
      ),
    ).resolves.toEqual(order);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/p2p/orders',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer session-token',
          'Idempotency-Key': 'create-key',
        }),
        body: JSON.stringify({
          side: 'SELL_KUM',
          quantityKum: 5,
          priceDrub: 41,
          comment: 'Только обмен в игре',
        }),
      }),
    );
  });

  it('requires login for trading actions and does not send unauthenticated requests', async () => {
    vi.mocked(session.getToken).mockReturnValue(null);

    await expect(p2pApi.takeOrder('order-1', 'take-key')).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('takes and cancels orders using their backend routes', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ tradeId: 'trade-1' }))
      .mockResolvedValueOnce(json({ ...order, status: 'CANCELLED' }));

    await p2pApi.takeOrder('order/1', 'take-key');
    await p2pApi.cancelOrder('order/1');

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/p2p/orders/order%2F1/take',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'Idempotency-Key': 'take-key' }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/v1/p2p/orders/order%2F1',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('preserves server errors and reports network failures', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ code: 'INSUFFICIENT_FUNDS', message: 'Недостаточно средств' }, 422),
    );
    await expect(p2pApi.takeOrder('order-1', 'key')).rejects.toMatchObject({
      status: 422,
      code: 'INSUFFICIENT_FUNDS',
      message: 'Недостаточно средств',
    });

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(p2pApi.listOrders({ side: 'SELL_KUM' })).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });

  it('loads the authenticated user’s trades', async () => {
    fetchMock.mockResolvedValueOnce(json({ items: [] }));

    await p2pApi.listMyTrades();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/p2p/trades?page=0&size=20',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer session-token' }),
      }),
    );
  });
});
