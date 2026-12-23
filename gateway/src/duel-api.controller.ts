import {
  Controller,
  Get,
  Headers,
  HttpException,
  Param,
  Post,
  Body,
} from '@nestjs/common';
import { CoreApiService } from './core-api.service.js';

@Controller('api/v1/duels')
export class DuelApiController {
  constructor(private readonly coreApiService: CoreApiService) {}

  @Get('active')
  active(@Headers('authorization') authorization?: string) {
    return this.forward('/api/v1/duels/active', 'GET', authorization);
  }

  @Get('open')
  open(@Headers('authorization') authorization?: string) {
    return this.forward('/api/v1/duels/open', 'GET', authorization);
  }

  @Post('queue')
  joinQueue(@Headers('authorization') authorization?: string) {
    return this.forward('/api/v1/duels/queue', 'POST', authorization);
  }

  @Post('queue/cancel')
  cancelQueue(@Headers('authorization') authorization?: string) {
    return this.forward('/api/v1/duels/queue/cancel', 'POST', authorization);
  }

  @Get(':duelId')
  get(
    @Headers('authorization') authorization: string | undefined,
    @Param('duelId') id: string,
  ) {
    return this.forward(
      `/api/v1/duels/${encodeURIComponent(id)}`,
      'GET',
      authorization,
    );
  }

  @Post(':duelId/answers')
  answer(
    @Headers('authorization') authorization: string | undefined,
    @Param('duelId') id: string,
    @Body() body: { answer: string },
  ) {
    return this.forward(
      `/api/v1/duels/${encodeURIComponent(id)}/answers`,
      'POST',
      authorization,
      body,
    );
  }

  @Post(':duelId/votes')
  vote(
    @Headers('authorization') authorization: string | undefined,
    @Param('duelId') id: string,
    @Body() body: { side: string },
  ) {
    return this.forward(
      `/api/v1/duels/${encodeURIComponent(id)}/votes`,
      'POST',
      authorization,
      body,
    );
  }

  private async forward(
    path: string,
    method: 'GET' | 'POST',
    authorization?: string,
    body?: unknown,
  ) {
    const result = await this.coreApiService.forward(
      path,
      method,
      authorization,
      body,
    );
    if (result.status >= 400) {
      throw new HttpException(
        result.body ?? 'Core API request failed',
        result.status,
      );
    }
    return result.body;
  }
}
