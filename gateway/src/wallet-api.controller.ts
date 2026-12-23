import {
  Controller,
  Get,
  Headers,
  Res,
  Query,
  BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import { CoreApiService } from './core-api.service.js';

@Controller('api/v1/wallet')
export class WalletHistoryApiController {
  constructor(private readonly core: CoreApiService) {}

  @Get('history')
  async history(
    @Headers('authorization') auth: string | undefined,
    @Res() res: Response,
    @Query('offset') offset?: string,
  ) {
    if (offset !== undefined && !/^\d{1,8}$/.test(offset))
      throw new BadRequestException();
    const result = await this.core.forward(
      '/api/v1/wallet/history?offset=' + (offset ?? '0'),
      'GET',
      auth,
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.status(result.status).send(result.body ?? undefined);
  }
}
