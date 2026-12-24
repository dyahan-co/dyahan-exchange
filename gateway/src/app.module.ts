import { DuelApiController } from './duel-api.controller.js';
import { GuessQuestionAdminApiController } from './guess-question-admin-api.controller.js';
import { WalletHistoryApiController } from './wallet-api.controller.js';
import { BankApiController } from './bank-api.controller.js';
import { P2pApiController } from './p2p-api.controller.js';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { CoreApiController } from './core-api.controller.js';
import { CoreApiService } from './core-api.service.js';
import { RouletteApiController } from './roulette-api.controller.js';
import { ChatApiController } from './chat-api.controller.js';

@Module({
  imports: [],
  controllers: [
    DuelApiController,
    GuessQuestionAdminApiController,
    WalletHistoryApiController,
    BankApiController,
    P2pApiController,
    ChatApiController,
    AppController,
    CoreApiController,
    RouletteApiController,
  ],
  providers: [AppService, CoreApiService],
})
export class AppModule {}
