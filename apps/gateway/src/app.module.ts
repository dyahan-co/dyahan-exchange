import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { RouletteModule } from './roulette/roulette.module';
import { DuelApiController } from './duel-api.controller';
import { CoreApiService } from './core-api.service';
import { AuthApiController } from './auth-api.controller';
import { WalletApiController } from './wallet-api.controller';
import { GuessQuestionAdminApiController } from './guess-question-admin-api.controller';

@Module({
  imports: [RouletteModule],
  controllers: [
    HealthController,
    DuelApiController,
    AuthApiController,
    WalletApiController,
    GuessQuestionAdminApiController,
  ],
  providers: [CoreApiService],
})
export class AppModule {}
