import { jest } from '@jest/globals';
import type { Response } from 'express';
import type { CoreApiService } from './core-api.service.js';
import { P2pApiController } from './p2p-api.controller.js';

describe('P2pApiController', () => {
  const forward = jest.fn<CoreApiService['forward']>();
  const controller = new P2pApiController({
    forward,
  } as unknown as CoreApiService);
  const res = {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    sendStatus: jest.fn().mockReturnThis(),
  } as unknown as Response;

  beforeEach(() => {
    jest.clearAllMocks();
    forward.mockResolvedValue({ status: 200, body: { ok: true } });
  });

  it('forwards book and create requests', async () => {
    await controller.offers('Bearer a', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/p2p/offers',
      'GET',
      'Bearer a',
      undefined,
      undefined,
    );
    const body = { side: 'SELL', quantity: 2, price: 42 };
    await controller.create('Bearer a', 'key', body, res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/p2p/offers',
      'POST',
      'Bearer a',
      body,
      'key',
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith({ ok: true });
  });

  it('forwards trade and offer actions with encoded identifiers', async () => {
    await controller.offerAction('a/b', 'take', 'Bearer a', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/p2p/offers/a%2Fb/take',
      'POST',
      'Bearer a',
      undefined,
      undefined,
    );
    await controller.offerAction('a', 'cancel', 'Bearer a', res);
    await controller.trades('Bearer a', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/p2p/trades',
      'GET',
      'Bearer a',
      undefined,
      undefined,
    );
    await controller.trade('a/b', 'Bearer a', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/p2p/trades/a%2Fb',
      'GET',
      'Bearer a',
      undefined,
      undefined,
    );
    await controller.tradeAction('a', 'confirm', 'Bearer a', res);
    await controller.tradeAction('a', 'cancel', 'Bearer a', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/p2p/trades/a/cancel',
      'POST',
      'Bearer a',
      undefined,
      undefined,
    );
  });

  it('rejects unknown actions', () => {
    controller.offerAction('a', 'other', 'Bearer a', res);
    controller.tradeAction('a', 'other', 'Bearer a', res);
    expect(res.sendStatus).toHaveBeenCalledWith(404);
    expect(forward).not.toHaveBeenCalled();
  });
});
