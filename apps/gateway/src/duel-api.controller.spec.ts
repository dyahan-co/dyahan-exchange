import { DuelApiController } from './duel-api.controller';
import { CoreApiService } from './core-api.service';

describe('DuelApiController', () => {
  const coreApiService = {
    forward: jest.fn(),
  };
  const controller = new DuelApiController(coreApiService as unknown as CoreApiService);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('forwards active, open and queue cancellation requests', async () => {
    const duel = { duelId: 'duel-1', status: 'WAITING' };
    coreApiService.forward.mockResolvedValue({ status: 200, body: duel });

    await expect(controller.active('Bearer session-token')).resolves.toEqual(duel);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/duels/active',
      'GET',
      'Bearer session-token',
      undefined,
    );

    await expect(controller.open('Bearer session-token')).resolves.toEqual(duel);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/duels/open',
      'GET',
      'Bearer session-token',
      undefined,
    );

    await expect(controller.cancelQueue('Bearer session-token')).resolves.toEqual(duel);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/duels/queue/cancel',
      'POST',
      'Bearer session-token',
      undefined,
    );
  });

  it('forwards queue requests with the bearer header', async () => {
    const body = { duelId: 'duel-1', status: 'WAITING' };
    coreApiService.forward.mockResolvedValueOnce({ status: 200, body });

    await expect(controller.joinQueue('Bearer session-token')).resolves.toEqual(body);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/duels/queue',
      'POST',
      'Bearer session-token',
      undefined,
    );
  });

  it('encodes the duel ID and forwards get, answer and vote requests', async () => {
    const answerBody = { answer: 'кот' };
    const voteBody = { side: 'A' };
    coreApiService.forward.mockResolvedValue({ status: 200, body: { status: 'VOTING' } });

    await controller.get('Bearer session-token', 'duel/1');
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/duels/duel%2F1',
      'GET',
      'Bearer session-token',
      undefined,
    );

    await controller.answer('Bearer session-token', 'duel/1', answerBody);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/duels/duel%2F1/answers',
      'POST',
      'Bearer session-token',
      answerBody,
    );

    await controller.vote('Bearer session-token', 'duel/1', voteBody);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/duels/duel%2F1/votes',
      'POST',
      'Bearer session-token',
      voteBody,
    );
  });

  it('preserves Core API errors and status codes', async () => {
    coreApiService.forward
      .mockResolvedValueOnce({ status: 409, body: { message: 'Дуэль уже активна' } })
      .mockResolvedValueOnce({ status: 502, body: null });

    await expect(controller.joinQueue('Bearer session-token')).rejects.toMatchObject({
      status: 409,
    });
    await expect(controller.active()).rejects.toMatchObject({
      status: 502,
      message: 'Core API request failed',
    });
  });
});
