import { jest } from '@jest/globals';
import type { Response } from 'express';
import { ChatApiController } from './chat-api.controller.js';
import type { CoreApiService } from './core-api.service.js';

it('forwards only the chat routes with the session, cursor and message intact', async () => {
  const forward = jest.fn<CoreApiService['forward']>().mockResolvedValue({
    status: 200,
    body: { messages: [] },
  });
  const controller = new ChatApiController({
    forward,
  } as unknown as CoreApiService);
  const res = {
    setHeader: jest.fn().mockReturnThis(),
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  } as unknown as Response;

  await controller.list('Bearer token', res);
  await controller.open('Bearer token', { nickname: 'bob' }, res);
  await controller.history('Bearer token', 'id', undefined, undefined, res);
  await controller.history('Bearer token', 'id', '50', undefined, res);
  await controller.send(
    'Bearer token',
    'id',
    { body: 'hello', clientId: 'message' },
    res,
  );

  expect(forward.mock.calls).toEqual([
    ['/api/v1/chat/threads', 'GET', 'Bearer token', undefined],
    ['/api/v1/chat/threads', 'POST', 'Bearer token', { nickname: 'bob' }],
    ['/api/v1/chat/threads/id/messages', 'GET', 'Bearer token', undefined],
    [
      '/api/v1/chat/threads/id/messages?before=50',
      'GET',
      'Bearer token',
      undefined,
    ],
    [
      '/api/v1/chat/threads/id/messages',
      'POST',
      'Bearer token',
      { body: 'hello', clientId: 'message' },
    ],
  ]);
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
});
