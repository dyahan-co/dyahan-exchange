import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CoreApiService } from './core-api.service.js';

@Controller('api/v1/p2p')
export class P2pApiController {
  constructor(private readonly core: CoreApiService) {}

  private async send(
    res: Response,
    path: string,
    method: 'GET' | 'POST',
    auth?: string,
    body?: unknown,
    key?: string,
  ) {
    const result = await this.core.forward(
      '/api/v1/p2p/' + path,
      method,
      auth,
      body,
      key,
    );
    res.status(result.status).send(result.body ?? undefined);
  }

  @Get('offers')
  offers(@Headers('authorization') auth: string, @Res() res: Response) {
    return this.send(res, 'offers', 'GET', auth);
  }

  @Post('offers')
  create(
    @Headers('authorization') auth: string,
    @Headers('idempotency-key') key: string,
    @Body() body: unknown,
    @Res() res: Response,
  ) {
    return this.send(res, 'offers', 'POST', auth, body, key);
  }

  @Post('offers/:id/:action')
  offerAction(
    @Param('id') id: string,
    @Param('action') action: string,
    @Headers('authorization') auth: string,
    @Res() res: Response,
  ) {
    if (!['take', 'cancel'].includes(action)) return res.sendStatus(404);
    return this.send(
      res,
      'offers/' + encodeURIComponent(id) + '/' + action,
      'POST',
      auth,
    );
  }

  @Get('trades')
  trades(@Headers('authorization') auth: string, @Res() res: Response) {
    return this.send(res, 'trades', 'GET', auth);
  }

  @Get('trades/:id')
  trade(
    @Param('id') id: string,
    @Headers('authorization') auth: string,
    @Res() res: Response,
  ) {
    return this.send(res, 'trades/' + encodeURIComponent(id), 'GET', auth);
  }

  @Post('trades/:id/:action')
  tradeAction(
    @Param('id') id: string,
    @Param('action') action: string,
    @Headers('authorization') auth: string,
    @Res() res: Response,
  ) {
    if (!['confirm', 'cancel'].includes(action)) return res.sendStatus(404);
    return this.send(
      res,
      'trades/' + encodeURIComponent(id) + '/' + action,
      'POST',
      auth,
    );
  }
}
