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

  it('encodes the duel ID and forwards the answer payload', async () => {
    const body = { answer: 'Промпт' };
    coreApiService.forward.mockResolvedValueOnce({ status: 200, body: { status: 'VOTING' } });

    await controller.answer('Bearer session-token', 'duel/1', body);

    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/duels/duel%2F1/answers',
      'POST',
      'Bearer session-token',
      body,
    );
  });

  it('preserves Core API errors and status codes', async () => {
    coreApiService.forward.mockResolvedValueOnce({
      status: 409,
      body: { message: 'Раунд завершён' },
    });

    await expect(controller.joinQueue('Bearer session-token')).rejects.toMatchObject({
      status: 409,
    });
  });
});
