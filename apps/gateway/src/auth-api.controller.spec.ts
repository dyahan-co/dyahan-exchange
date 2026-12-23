import { AuthApiController } from './auth-api.controller';
import { CoreApiService } from './core-api.service';

describe('AuthApiController', () => {
  const coreApiService = { forward: jest.fn() };
  const controller = new AuthApiController(coreApiService as unknown as CoreApiService);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('forwards register, login, logout and me calls', async () => {
    const registerBody = { nickname: 'neo', password: 'secret', noticeAccepted: true };
    const loginBody = { nickname: 'neo', password: 'secret' };
    const user = { userId: 'u1', nickname: 'neo' };

    coreApiService.forward.mockResolvedValue({ status: 200, body: user });

    await expect(controller.register(registerBody)).resolves.toEqual(user);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/auth/register',
      'POST',
      undefined,
      registerBody,
    );

    await expect(controller.login(loginBody)).resolves.toEqual(user);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/auth/login',
      'POST',
      undefined,
      loginBody,
    );

    await expect(controller.logout('Bearer token')).resolves.toEqual(user);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/auth/logout',
      'POST',
      'Bearer token',
      undefined,
    );

    await expect(controller.me('Bearer token')).resolves.toEqual(user);
    expect(coreApiService.forward).toHaveBeenCalledWith(
      '/api/v1/auth/me',
      'GET',
      'Bearer token',
      undefined,
    );
  });

  it('passes through core status codes and falls back to a generic message', async () => {
    coreApiService.forward
      .mockResolvedValueOnce({ status: 401, body: { message: 'Unauthorized' } })
      .mockResolvedValueOnce({ status: 502, body: null });

    await expect(controller.me()).rejects.toMatchObject({
      status: 401,
      response: { message: 'Unauthorized' },
    });
    await expect(controller.login({ nickname: 'neo', password: 'x' })).rejects.toMatchObject({
      status: 502,
      message: 'Core API request failed',
    });
  });
});
