import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CoreApiService } from './core-api.service.js';

@Controller('api/v1/chat/threads')
export class ChatApiController {
  constructor(private readonly core: CoreApiService) {}

  private async forward(
    res: Response,
    method: 'GET' | 'POST',
    suffix: string,
    authorization?: string,
    body?: unknown,
  ) {
    const result = await this.core.forward(
      '/api/v1/chat/threads' + suffix,
      method,
      authorization,
      body,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.status).send(result.body ?? undefined);
  }

  @Get()
  list(@Headers('authorization') auth: string, @Res() res: Response) {
    return this.forward(res, 'GET', '', auth);
  }

  @Post()
  open(
    @Headers('authorization') auth: string,
    @Body() body: unknown,
    @Res() res: Response,
  ) {
    return this.forward(res, 'POST', '', auth, body);
  }

  @Get(':id/messages')
  history(
    @Headers('authorization') auth: string,
    @Param('id') id: string,
    @Query('before') before: string | undefined,
    @Query('after') after: string | undefined,
    @Res() res: Response,
  ) {
    const query =
      before === undefined ? '' : '?before=' + encodeURIComponent(before);
    return this.forward(
      res,
      'GET',
      '/' + encodeURIComponent(id) + '/messages' + query,
      auth,
    );
  }

  @Post(':id/messages')
  send(
    @Headers('authorization') auth: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Res() res: Response,
  ) {
    return this.forward(
      res,
      'POST',
      '/' + encodeURIComponent(id) + '/messages',
      auth,
      body,
    );
  }
}
