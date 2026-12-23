import { Body, Controller, Get, Headers, HttpException, Post } from '@nestjs/common';
import { CoreApiService } from './core-api.service';

@Controller('api/v1/auth')
export class AuthApiController {
  constructor(private readonly coreApiService: CoreApiService) {}

  @Post('register')
  register(@Body() body: unknown) {
    return this.forward('/api/v1/auth/register', 'POST', undefined, body);
  }

  @Post('login')
  login(@Body() body: unknown) {
    return this.forward('/api/v1/auth/login', 'POST', undefined, body);
  }

  @Post('logout')
  logout(@Headers('authorization') authorization?: string) {
    return this.forward('/api/v1/auth/logout', 'POST', authorization);
  }

  @Get('me')
  me(@Headers('authorization') authorization?: string) {
    return this.forward('/api/v1/auth/me', 'GET', authorization);
  }

  private async forward(
    path: string,
    method: 'GET' | 'POST',
    authorization?: string,
    body?: unknown,
  ) {
    const result = await this.coreApiService.forward(path, method, authorization, body);
    if (result.status >= 400) {
      throw new HttpException(result.body ?? 'Core API request failed', result.status);
    }
    return result.body;
  }
}
