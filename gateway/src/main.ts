import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
  });

  // Лимит увеличен только для отправки фотографий.
  app.use('/api/v1/chat/threads/:id/photos', json({ limit: '8mb' }));

  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: true, limit: '100kb' }));

  await app.listen(process.env.PORT ?? 3000);
}

await bootstrap();
