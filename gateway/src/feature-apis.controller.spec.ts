import { jest } from '@jest/globals';
import {
  BadRequestException,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';
import type { CoreApiService } from './core-api.service.js';
import { BankApiController } from './bank-api.controller.js';
import { DuelApiController } from './duel-api.controller.js';
import { WalletHistoryApiController } from './wallet-api.controller.js';
import { GuessQuestionAdminApiController } from './guess-question-admin-api.controller.js';

describe('Bank and wallet APIs', () => {
  const forward = jest.fn<CoreApiService['forward']>();
  const core = { forward } as unknown as CoreApiService;
  const bank = new BankApiController(core);
  const wallet = new WalletHistoryApiController(core);
  const res = {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    setHeader: jest.fn(),
  } as unknown as ExpressResponse;
  beforeEach(() => {
    jest.clearAllMocks();
    forward.mockResolvedValue({ status: 201, body: { ok: true } });
  });

  it('forwards bank actions and preserves the response', async () => {
    await bank.board(undefined, res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/bank/loans/board?offset=0',
      'GET',
    );
    await bank.board('100', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/bank/loans/board?offset=100',
      'GET',
    );
    await expect(bank.board('../', res)).rejects.toThrow(BadRequestException);
    await bank.active('Bearer a', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/bank/loans/active',
      'GET',
      'Bearer a',
    );
    await bank.issue('Bearer a', 'key', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/bank/loans',
      'POST',
      'Bearer a',
      undefined,
      'key',
    );
    await bank.reset('a/b', 'Bearer a', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/bank/loans/a%2Fb/demo-reset',
      'POST',
      'Bearer a',
    );
    await bank.repay('a/b', 'Bearer a', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/bank/loans/a%2Fb/repay',
      'POST',
      'Bearer a',
    );
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.send).toHaveBeenCalledWith({ ok: true });
  });

  it('validates history pagination and prevents caching', async () => {
    await wallet.history('Bearer a', res);
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/wallet/history?offset=0',
      'GET',
      'Bearer a',
    );
    await wallet.history('Bearer a', res, '100');
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/wallet/history?offset=100',
      'GET',
      'Bearer a',
    );
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    await expect(wallet.history('Bearer a', res, '-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('handles empty responses', async () => {
    forward.mockResolvedValue({ status: 204, body: null });
    await bank.active('Bearer a', res);
    expect(res.send).toHaveBeenLastCalledWith(undefined);
    await wallet.history('Bearer a', res);
    expect(res.send).toHaveBeenLastCalledWith(undefined);
  });
});

describe('Duel API', () => {
  const forward = jest.fn<CoreApiService['forward']>();
  const duel = new DuelApiController({ forward } as unknown as CoreApiService);
  beforeEach(() => {
    jest.clearAllMocks();
    forward.mockResolvedValue({ status: 200, body: { ok: true } });
  });
  it('forwards all duel actions', async () => {
    await duel.active('Bearer a');
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/duels/active',
      'GET',
      'Bearer a',
      undefined,
    );
    await duel.open('Bearer a');
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/duels/open',
      'GET',
      'Bearer a',
      undefined,
    );
    await duel.joinQueue('Bearer a');
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/duels/queue',
      'POST',
      'Bearer a',
      undefined,
    );
    await duel.cancelQueue('Bearer a');
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/duels/queue/cancel',
      'POST',
      'Bearer a',
      undefined,
    );
    await duel.get('Bearer a', 'a/b');
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/duels/a%2Fb',
      'GET',
      'Bearer a',
      undefined,
    );
    await duel.answer('Bearer a', 'a/b', { answer: 'hello' });
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/duels/a%2Fb/answers',
      'POST',
      'Bearer a',
      { answer: 'hello' },
    );
    await duel.vote('Bearer a', 'a/b', { side: 'A' });
    expect(forward).toHaveBeenLastCalledWith(
      '/api/v1/duels/a%2Fb/votes',
      'POST',
      'Bearer a',
      { side: 'A' },
    );
  });
  it('propagates core errors', async () => {
    forward.mockResolvedValue({ status: 403, body: null });
    await expect(duel.active()).rejects.toThrow(HttpException);
    forward.mockResolvedValue({ status: 400, body: { message: 'invalid' } });
    await expect(duel.open()).rejects.toMatchObject({
      status: 400,
      response: { message: 'invalid' },
    });
  });
});

describe('Guess question upload API', () => {
  const controller = new GuessQuestionAdminApiController();
  const image = {
    buffer: Buffer.from('image'),
    originalname: 'image.png',
    mimetype: 'image/png',
    size: 5,
  };
  afterEach(() => jest.restoreAllMocks());
  it('requires an image', async () => {
    await expect(controller.add('Bearer a', undefined, {})).rejects.toThrow(
      BadRequestException,
    );
  });
  it('forwards multipart data and authorization', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"id":"q1"}', { status: 201 }));
    await expect(
      controller.add('Bearer a', image, { answer: 'cat', hint: 'animal' }),
    ).resolves.toEqual({ id: 'q1' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/v1/admin/guess-questions');
    expect(options?.headers).toEqual({ Authorization: 'Bearer a' });
    const form = options?.body as FormData;
    expect(form.get('answer')).toBe('cat');
    expect(form.get('hint')).toBe('animal');
    expect((form.get('image') as File).name).toBe('image.png');
  });
  it('handles defaults, plain text, errors and unavailable core', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch');
    fetchMock.mockResolvedValueOnce(new Response('ok'));
    await expect(
      controller.add(
        undefined,
        { ...image, originalname: '', mimetype: '' },
        {},
      ),
    ).resolves.toBe('ok');
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({});
    fetchMock.mockResolvedValueOnce(
      new Response('{"message":"bad"}', { status: 400 }),
    );
    await expect(controller.add('Bearer a', image, {})).rejects.toMatchObject({
      status: 400,
    });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(controller.add('Bearer a', image, {})).rejects.toThrow(
      HttpException,
    );
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(controller.add('Bearer a', image, {})).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
