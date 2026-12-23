import { WalletApiController } from './wallet-api.controller';
import { CoreApiService } from './core-api.service';

describe('WalletApiController', () => {
  const coreApiService = { forward: jest.fn() };
  const controller = new WalletApiController(coreApiService as unknown as CoreApiService);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('forwards the bearer header to core wallet endpoint', async () => {
    const wallet = { currency: 'KUM', balanceMinor: '100' };
    coreApiService.forward.mockResolvedValueOnce({ status: 200, body: wallet });

    await expect(controller.wallet('Bearer token')).resolves.toEqual(wallet);
    expect(coreApiService.forward).toHaveBeenCalledWith('/api/v1/wallet', 'GET', 'Bearer token');
  });

  it('preserves core errors and provides a fallback message', async () => {
    coreApiService.forward
      .mockResolvedValueOnce({ status: 401, body: { message: 'Unauthorized' } })
      .mockResolvedValueOnce({ status: 500, body: null });

    await expect(controller.wallet()).rejects.toMatchObject({ status: 401 });
    await expect(controller.wallet()).rejects.toMatchObject({
      status: 500,
      message: 'Core API request failed',
    });
  });
});
