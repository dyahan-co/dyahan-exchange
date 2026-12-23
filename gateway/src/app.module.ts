import { BankApiController } from './bank-api.controller.js';
import { P2pApiController } from './p2p-api.controller.js';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { CoreApiController } from './core-api.controller.js';
import { CoreApiService } from './core-api.service.js';
import { RouletteApiController } from './roulette-api.controller.js';

@Module({
  imports: [],
  controllers: [
    BankApiController,
    P2pApiController,
    AppController,
    CoreApiController,
    RouletteApiController,
  ],
  providers: [AppService, CoreApiService],
})
export class AppModule {}
