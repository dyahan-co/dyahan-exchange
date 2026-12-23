import {
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Res,
  Query,
  BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import { CoreApiService } from './core-api.service.js';

@Controller('api/v1/bank/loans')
export class BankApiController {
  constructor(private readonly core: CoreApiService) {}

  @Get('board')
  async board(
    @Query('offset') offset: string | undefined,
    @Res() res: Response,
  ) {
    if (offset !== undefined && !/^\d{1,9}$/.test(offset))
      throw new BadRequestException('Некорректное смещение');
    const result = await this.core.forward(
      '/api/v1/bank/loans/board?offset=' + (offset ?? '0'),
      'GET',
    );
    return res.status(result.status).send(result.body ?? undefined);
  }

  @Get('active')
  async active(@Headers('authorization') auth: string, @Res() res: Response) {
    const result = await this.core.forward(
      '/api/v1/bank/loans/active',
      'GET',
      auth,
    );
    return res.status(result.status).send(result.body ?? undefined);
  }

  @Post()
  async issue(
    @Headers('authorization') auth: string,
    @Headers('idempotency-key') key: string,
    @Res() res: Response,
  ) {
    const result = await this.core.forward(
      '/api/v1/bank/loans',
      'POST',
      auth,
      undefined,
      key,
    );
    return res.status(result.status).send(result.body ?? undefined);
  }

  @Post(':id/demo-reset')
  async reset(
    @Param('id') id: string,
    @Headers('authorization') auth: string,
    @Res() res: Response,
  ) {
    const result = await this.core.forward(
      '/api/v1/bank/loans/' + encodeURIComponent(id) + '/demo-reset',
      'POST',
      auth,
    );
    return res.status(result.status).send(result.body ?? undefined);
  }

  @Post(':id/repay')
  async repay(
    @Param('id') id: string,
    @Headers('authorization') auth: string,
    @Res() res: Response,
  ) {
    const result = await this.core.forward(
      '/api/v1/bank/loans/' + encodeURIComponent(id) + '/repay',
      'POST',
      auth,
    );
    return res.status(result.status).send(result.body ?? undefined);
  }
}
