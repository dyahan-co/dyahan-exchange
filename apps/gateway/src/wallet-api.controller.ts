import { Controller, Get, Headers, HttpException } from '@nestjs/common';
import { CoreApiService } from './core-api.service';

@Controller('api/v1/wallet')
export class WalletApiController {
  constructor(private readonly coreApiService: CoreApiService) {}

  @Get()
  async wallet(@Headers('authorization') authorization?: string) {
    const result = await this.coreApiService.forward('/api/v1/wallet', 'GET', authorization);
    if (result.status >= 400) {
      throw new HttpException(result.body ?? 'Core API request failed', result.status);
    }
    return result.body;
  }
}
